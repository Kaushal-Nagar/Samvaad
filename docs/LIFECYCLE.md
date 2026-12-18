# Connection handling & lifecycle management

## State machines

**Connection** (`connectionState` event)

| State | Host meaning | Client meaning |
|---|---|---|
| `idle` | Server stopped | Not connected |
| `listening` | Server up, waiting for a client | – |
| `connecting` | – | TCP connect + `join` in progress |
| `connected` | Client admitted | Joined the room |
| `reconnecting` | Client dropped unexpectedly; room held 30 s for the same `clientId` | Link lost; exponential backoff retries for 60 s |
| `disconnected` | – | Host closed the room on purpose (`bye`) |
| `failed` | – | Connect refused, wrong room, busy, or retries ran out |

**Call** (`callState` event): `idle → outgoing/incoming → connecting → active ⇄ reconnecting → ended`.

## Failure handling

| Situation | Detection | Behaviour |
|---|---|---|
| Wrong IP / host not running | `Socket.connect` 5 s timeout | `failed`, error banner |
| Wrong Room ID | `join_reject invalid_room` | `failed`, no retry |
| Second client | `join_reject busy` | `failed` |
| Host does not answer the call | 30 s ring timeout | Host sends `call_reject missed`; Client shows "No answer" |
| Host is already in a call | `call_reject busy` | "Host is busy" |
| Wi-Fi drop / phone out of range | Heartbeat (ping 3 s, dead after 10 s), `PeerConnectionState.DISCONNECTED/FAILED`, `NetworkCallback` | Call shown as *Reconnecting*; Client reconnects with `resume` and restarts ICE; call ends after 20 s without media |
| TCP link lost but media still flowing | Heartbeat | Call stays active; only signaling reconnects |
| Graceful leave | `bye` frame | No reconnect; the room or call closes cleanly |
| Media never connects | 20 s connect timeout | `end {error}` sent, resources released |
| Either side ends the call | `end` message | Both run the same cleanup path |

## App background / foreground

* `AppState` changes are forwarded to native (`setAppInBackground`).
* **Backgrounded during a call:** camera capture is stopped (Android does not let background apps
  use the camera) and the video track is disabled. Audio keeps flowing. The peer receives
  `media_state {camera:false}` and shows "Camera is off". `CallForegroundService`
  (`camera|microphone`, started when the call connects while the app is in the foreground) keeps
  the process and the microphone alive.
* **Foregrounded:** capture restarts (unless the user had turned the camera off) and the peer is
  told the camera is back.
* **Room survives the UI:** `CallManager` is a process-wide singleton. While hosting,
  `HostingService` (foreground service, type `connectedDevice`, `stopWithTask=false`, with a partial
  wake lock and a Wi-Fi lock) keeps the signaling server and NSD alive, even if the app is swiped
  from recents. Its notification has a **Stop hosting** action.
* **Incoming call while the app is not in front** (backgrounded, locked or UI closed):
  * `IncomingCallNotifier` posts a CallStyle notification (Answer / Decline) with a full-screen
    intent to the native `IncomingCallActivity`, which shows over the lock screen.
  * `CallTonePlayer` plays the app's own ringtone; the notification channel itself is silent.
  * **Answer** opens `MainActivity` with `ACTION_ANSWER`, which accepts the call natively when
    camera and mic are granted. **Decline** goes through `CallActionReceiver`.
  * The activity closes itself when the call leaves the ringing state.
* **UI re-attach:** when React restarts, the module attaches a new event sink and `CallStore`
  re-syncs from `getState()` (role, room, peer, call state).

## Permissions

* Camera and microphone are requested only when the user starts or accepts a call.
* **Denied:** the action stops and an explanation is shown. Declining on the Host side sends
  `call_reject`, so the caller is not left ringing.
* **Denied permanently ("Don't ask again"):** a dialog offers *Open Settings*. After the user grants
  the permission there, the next attempt works, with no app restart needed.
* POST_NOTIFICATIONS (Android 13+) is requested when hosting starts. It is optional and only used
  for the notifications.

## Audio routing

`CallAudioController` lists outputs from `AudioManager.availableCommunicationDevices` (Android 12+)
or the output devices (older versions), and selects one with `setCommunicationDevice` (or the
speakerphone flag / Bluetooth SCO on older versions).
* A call starts on Bluetooth or a wired headset if one is connected, otherwise the loudspeaker.
* An `AudioDeviceCallback` switches to a headset that connects mid-call, and falls back to the
  speaker when the selected device disconnects.
* Every change is sent to JS as an `audioRoutes` event.

## Audio interruptions

`CallAudioController` holds `AUDIOFOCUS_GAIN` with `USAGE_VOICE_COMMUNICATION`. When focus is lost
(GSM call, another VoIP app, alarm), the mic is muted, the peer sees "Muted" and the UI shows
"Audio interrupted". When focus returns, the previous mic state is restored. The audio mode
(`MODE_IN_COMMUNICATION`) and the speaker route are restored when the call ends.

## Resource release (no leaks)

`CallManager.endCallInternal()` is the only teardown path and is idempotent. It runs for every
ending (hang-up, reject, timeout, network loss, error, host stop, React reload):

1. Cancels ring, connect, grace and ICE-restart timers.
2. Unpublishes video tracks from `VideoRouter`, then closes and disposes the `PeerConnection`.
3. `stopCapture()` and `dispose()` on the camera capturer, then disposes the tracks, sources,
   `SurfaceTextureHelper`, `PeerConnectionFactory` and `AudioDeviceModule`.
4. Abandons audio focus and restores the audio mode and speaker route.
5. Stops the foreground service and cancels notifications.

Other cleanup:
* `P2PCallModule.invalidate()` (React reload / UI destroyed) only **detaches its event sink**.
  `CallManager` is process-wide, so a running room or call continues under its foreground
  service, and the next React instance re-attaches and re-syncs from `getState()`.
* Stop hosting (button, back-confirm or the notification action) stops the server, unregisters
  NSD and stops `HostingService`. Leave room (Client) closes the socket gracefully with `bye`.
* Discovery runs only while the Nearby tab is visible and the device is not in a room.
* Video views (`EglRenderer`s) are released in `onDropViewInstance`.

## Duplicate listeners

* JS: `CallStore.attach()` keeps exactly one `onCallEvent` subscription. Calling it again is a no-op,
  and the returned disposer is used as the `useEffect` cleanup in `App.tsx` (safe under Fast
  Refresh and StrictMode).
* Native: each `SignalingConnection` owns its reader, writer and heartbeat threads. They stop when
  the connection closes, and a resumed client replaces the old link silently.
* NSD discovery and registration listeners are guarded so they cannot register twice.

## Back navigation & system UI (all Android versions)

* RN 0.89's `ReactActivity` routes back through `OnBackPressedCallback`, so one JS `BackHandler`
  covers the 3-button back key, gesture swipe-back and Android 13+ predictive back (enforced from
  targetSdk 36).
* **Nearby (home tab):** the first back shows "Press back again to exit"; a second one within 2 s
  exits.
* **Hosting screen with a running room:** back (header, key or swipe) asks for confirmation before
  stopping the room (`beforeRemove` listener).
* **During a call:** back is consumed. Leaving a call is only possible with End / Decline / Cancel.
* **Navigation bar height:** layouts use `useSafeAreaInsets()` (edge-to-edge), so the bottom
  controls and scroll content clear a 48 dp 3-button bar and a thin gesture handle alike.
  Verified on a Realme with 3-button nav and an Infinix with gesture nav.
* **Font scaling** is disabled (`allowFontScaling={false}` through `src/components/AppText.tsx`, and
  `fontScale = 1.0` pinned in `MainActivity`). Android's extra font padding is removed
  (`includeFontPadding: false`).
