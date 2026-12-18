# Samvaad: P2P video calling over LAN (Android)

*Samvaad* (संवाद) is Sanskrit for "dialogue, conversation". The repository and package keep the
technical name `LocalVideoCall` (`com.localvideocall`).

Icon: [`assets/logo.png`](assets/logo.png), AI-generated from a purpose-only prompt. From it:
* an adaptive launcher icon (the logo tile on `#380E27`, plus a themed monochrome layer)
* legacy square and round icons
* a white status-bar icon (`ic_stat_samvaad`) showing two phones with a signal between them

**[Website](https://kaushal-nagar.github.io/Samvaad/)** · **[Demo video](https://kaushal-nagar.github.io/Samvaad/#demo)** (two phones, side by side) · **[APK](https://github.com/Kaushal-Nagar/Samvaad/releases/latest)**

React Native (TypeScript) + Kotlin app for two Android phones on the same Wi-Fi or hotspot. One
phone **hosts** a room and runs its own signaling server. The other **joins** and places a two-way
video/audio call. Media goes device to device over WebRTC. There is no cloud backend, no
STUN/TURN server and no external signaling server.

| Layer | Choice |
|---|---|
| UI | React Native 0.89 (New Architecture, Hermes), TypeScript, MobX, React Navigation |
| Native | Kotlin: TurboModule `P2PCall` + Fabric component `P2PVideoView` (both from codegen specs) |
| Media | Google WebRTC (`io.github.webrtc-sdk:android`), Camera2 capturer, WebRTC audio device module |
| Signaling | TCP server on the Host (`ServerSocket`, port 8765), newline-delimited JSON |
| Discovery | Android NSD (`_p2pcall._tcp`) with a manual IP + Room ID fallback |

UI theme (Poppins, purple `#7D269F`, mint CTA `#B4D9C6`, dark in-call palette) is inspired by
AstroKarma's brand look.

**App features:**
* **Nearby radar home:** a rotating sweep shows Hosts as they are discovered.
* **Hosting screen:** pulsing broadcast rings, the room code and LAN addresses.
* **Sanskrit device names:** each phone gets a LocalSend-style name such as "Tejas Surya" or
  "Divya Rohini", with an icon avatar. The default name is derived from `ANDROID_ID`, so the same
  phone keeps the same name after a reinstall (IMEI is not readable by apps since Android 10). It
  is editable or shufflable, and is exchanged over NSD and the signaling handshake.
* **Call history:** stored with MMKV and grouped by day, with filters and long-press delete.
* **Light and dark themes:** follow the system, with an override in Settings. The call screen is
  always dark.
* **Lucide vector icons** throughout.
* **Real incoming-call UI when the app is not in front:**
  * While hosting, a foreground service ("Hosting as … · Stop hosting") keeps the room alive even
    if the app is swiped from recents.
  * An incoming call shows a system **CallStyle** notification (Answer / Decline) and a native
    **full-screen call screen** over the lock screen, with our own ringtone.
  * Accept opens the app straight into the call.
  * Settings → Calls checks and opens the required permissions: full-screen alerts, battery and
    the OEM background manager.
* **WhatsApp-style call screen:**
  * Tap the video to show or hide the controls; they auto-hide after 5 s.
  * Your own tile is large with flip and camera buttons while the controls show, and small with
    a mute badge when they hide.
  * Drag the tile to any corner; tap it to swap it with the main video.
  * **Audio output:** speaker / phone / wired / Bluetooth. With only speaker and phone available
    the button toggles between them; otherwise it opens a picker. A newly connected headset is
    selected automatically.

## Docs

* **[Technical document (PDF)](docs/Samvaad-Technical-Document.pdf)**: architecture and signaling diagrams, connection handling, lifecycle, dependencies and limitations in one file
* **[Plain-language guide (PDF)](docs/Samvaad-Guide.pdf)**: for non-technical readers, with a mind map, step-by-step screenshots, features, what-if scenarios and limitations
* [Architecture & signaling flow diagrams](docs/ARCHITECTURE.md)
* [Connection handling & lifecycle management](docs/LIFECYCLE.md)
* [Dependencies](docs/DEPENDENCIES.md)
* [Known limitations](docs/LIMITATIONS.md)

## Quick start (APK)

1. Download the latest **`Samvaad-x.y.z.apk`** from [Releases](https://github.com/Kaushal-Nagar/Samvaad/releases/latest) and install it on **two** Android phones (Android 7.0+ / API 24+).
2. Put both phones on the same Wi-Fi, **or** turn on Phone A's hotspot and join it from Phone B.
3. **Phone A → Host a room** (button on the Nearby tab). The Hosting screen shows the room code
   and IP.
4. **Phone B → Nearby tab.** The radar finds Phone A by its device name: tap **Join**. If it
   doesn't appear, use *Enter IP address manually*.
5. **Phone B → Start video call.** Phone A rings, even if the app is in the background or the
   screen is locked. Tap **Accept** (or Decline).
6. In the call:
   * Tap the video to show or hide the controls.
   * Controls: audio output, camera on/off, mute, end.
   * On your own tile: flip camera and camera on/off.
   * Either phone can end the call.
7. Optional, for ringing when the app is closed:
   * Settings → Calls: allow full-screen call alerts and unrestricted battery.
   * On Infinix, Tecno or itel phones, also allow the app in Phone Master → App Launch.

## Build from source

Prerequisites: Node ≥ 22.11, JDK 17, Android SDK (compileSdk 37, NDK 28.2), npm.

```bash
npm install
npm run android                 # debug build on a connected device (Metro starts automatically)

# release APK → android/app/build/outputs/apk/release/app-release.apk
# Signed with the permanent key if SAMVAAD_STORE_FILE/SAMVAAD_* are set in ~/.gradle/gradle.properties,
# otherwise with the debug key (fine for trying it out).
cd android && ./gradlew assembleRelease
```

Checks:

```bash
npx tsc --noEmit
npm run lint
```

## CI/CD & versioning

[`.github/workflows/release.yml`](.github/workflows/release.yml) runs on every push to `main`:
1. type-check, lint and unit tests
2. builds a **signed** release APK
3. publishes it as a GitHub Release `vX.Y.Z` with the APK and the plain-language guide PDF

**Versioning:**
* `versionCode` = number of commits on `main`, so it only ever goes up and each build installs
  over the previous one
* `versionName` = `APP_VERSION_BASE.versionCode` (base in `android/gradle.properties`, e.g. `1.0.42`)

Signing uses a permanent keystore stored outside the repo and provided to CI as secrets
(`SAMVAAD_KEYSTORE_BASE64`, `SAMVAAD_KEYSTORE_PASSWORD`). CI refuses to publish a debug-signed APK.

## Project layout

```
src/
  specs/                 codegen specs (TurboModule + Fabric component)
  native/                typed facade over the native module, video view wrapper
  store/                 MobX stores: CallStore (single native event subscription), HistoryStore,
                         IdentityStore, SettingsStore; persisted with MMKV
  identity/names.ts      Sanskrit device-name generator (seeded by ANDROID_ID) + avatar mapping
  screens/               Nearby (radar), Hosting, ManualConnect, History, Settings,
                         CallScreen + call/ (InCallView, AudioRouteSheet)
  components/            Button, Card, Badge, Banner, Avatar, Radar, PulseRings, CallAlertsCard, AppText
  theme/                 colors, fonts, radii (AstroKarma-inspired palette)
  utils/permissions.ts   camera / mic / notification permission flow
android/app/src/main/java/com/localvideocall/p2p/
  P2PCallModule.kt       TurboModule → CallManager
  CallManager.kt         state machine, protocol, reconnection, teardown
  signaling/             SignalingServer, SignalingConnection, NsdHelper, Protocol
  media/                 WebRtcEngine, VideoRouter/EglProvider, CallAudioController
  system/                HostingService, CallForegroundService, IncomingCallNotifier,
                         CallActionReceiver, CallTonePlayer, NetworkMonitor
  IncomingCallActivity.kt  native full-screen incoming call (lock screen / app closed)
  P2PVideoView*.kt       TextureView + EglRenderer Fabric view
```

## Native API (exposed to JS)

`startLocalServer()`, `stopLocalServer()`, `startDiscovery()`, `stopDiscovery()`,
`connectToHost(ip, port, roomId)`, `disconnect()`, `startVideoCall()`, `acceptCall()`,
`rejectCall()`, `endCall()`, `switchCamera()`, `toggleMicrophone()`, `toggleCamera()`,
`setAppInBackground(bool)`, `setAudioRoute(route)`, `setDeviceName(name)`, `getStableDeviceId()`,
`getCallAlertStatus()`, `openCallAlertSettings(kind)`, `getLocalIpAddresses()`, `getState()`.

Events (one typed `onCallEvent` emitter): `serverState`, `connectionState`, `callState`,
`incomingCall`, `hostFound`, `hostLost`, `discoveryState`, `mediaState`, `iceState`,
`peerConnectionState`, `audioRoutes`, `audioInterruption`, `network`, `error`.

## Verification (final build)

Tested devices: **Infinix X6731 (Android 15)** and **Realme RMX3870 (Android 16)**.


First on an Infinix X6731 (Android 15) acting as **Host on its own hotspot**, with the Client side
played by a desktop WebRTC peer ([aiortc](https://github.com/aiortc/aiortc)) and a raw TCP client
speaking the same signaling protocol. Then phone to phone:

| Check | Result |
|---|---|
| Server start, Room ID, IP list (`ap0`) | ✅ |
| NSD advertisement (`dns-sd -B _p2pcall._tcp` → `P2PCall-<room>` :8765, TXT `roomId`) | ✅ |
| Wrong Room ID → `join_reject invalid_room` | ✅ |
| Incoming-call screen, Decline → `call_reject` | ✅ |
| Accept → SDP offer/answer, trickle ICE, `connected` within 1 s | ✅ |
| Two-way media: phone renders remote video full-screen + own PiP; phone sends ~25 fps video + audio | ✅ |
| Mute / camera off / flip camera → peer gets `media_state`; camera hardware released when off | ✅ |
| Background mid-call → capture paused, audio continues; foreground → camera back | ✅ |
| End from phone / from peer; camera released (`dumpsys media.camera`), foreground service stopped | ✅ |
| Unexpected client socket drop → Host shows "Client lost – waiting…", call ended | ✅ |
| Permission denied on Accept → explanation, call rejected | ✅ |
| **Phone ↔ phone** (Infinix X6731 Android 15 = Host/hotspot, Realme RMX3870 Android 16 = Client) | |
| Client finds Host via NSD, connects, calls; Host accepts | ✅ |
| Two-way live video + audio, call timer on both | ✅ |
| Client mute + camera off → Host shows "Muted" + "Camera is off" | ✅ |
| Client Wi-Fi off 11 s mid-call → "Reconnecting…" → call resumes on its own (ICE restart) | ✅ |
| Client ends → camera + foreground service released on **both** phones | ✅ |
| Host ends → same cleanup on both | ✅ |
| Back key (3-button) / swipe-back (gesture) during a call → ignored; on Nearby → "press again to exit"; on Hosting → confirm | ✅ |
| System font size 1.3× → app text unchanged | ✅ |
| Light (Realme) + dark (Infinix) side by side: Nearby, Hosting, History, Settings, call screens | ✅ |
| Names exchanged: radar shows Host name; Host shows "<client> joined"; incoming call shows caller name | ✅ |
| History written on both phones (Outgoing / Incoming · 00:21) and kept after reinstall | ✅ |
| App data wiped twice → same device name both times (ANDROID_ID seed) | ✅ |
| Local PiP video clipped to its rounded border (TextureView renderer) | ✅ |
| Call controls auto-hide (5 s) → small tile; tap → controls + large tile; tap tile → swap; drag → snaps to corner | ✅ |
| Audio output toggle speaker ↔ earpiece (verified via `dumpsys audio` active communication device) | ✅ |
| Bluetooth / wired headset routes and the picker sheet | ⏳ implemented, not tested (no headset available) |
| Audio interruption (e.g. a regular phone call during a Samvaad call → mic muted, then restored) | ⏳ implemented, not device-tested |
| Realme hosting in background, screen off → call arrives → native full-screen call screen over lock screen → Accept → app opens in the live call | ✅ |
| Infinix (Transsion HiOS) as background Host, after allowing the app in Phone Master → App Launch (linked from Settings → Calls) | ✅ |
| Fresh install of the CI-built `Samvaad-1.0.x.apk` from GitHub Releases on both phones → call works | ✅ |

## Testing scenarios (assignment §8)

| Scenario | How |
|---|---|
| Host starts the local server | Nearby → **Host a room**: room code + IP:port shown, status "Waiting for someone to join…" |
| Client discovers and connects | Nearby radar shows the Host by name (NSD) → **Join** (or *Enter IP address manually*) |
| Client starts a call; Host accepts / rejects | Start video call → incoming screen → Accept / Decline |
| Live two-way video and audio | Remote video full-screen, local preview picture-in-picture |
| Camera switch / mic mute / camera on-off | In-call controls; the other phone shows "Muted" / "Camera is off" |
| Either phone ends the call | End on either phone |
| Network drops and comes back mid-call | Turn Wi-Fi off on one phone, then on again within ~20 s: *Reconnecting…* → active |
| Background / foreground | Home button mid-call: audio continues, the other phone sees "Camera is off"; return → video resumes |
| Permission denied and granted again | Deny camera → explanation; "Don't ask again" → *Open Settings*; grant → call works |
| Resources released | After End, the camera indicator turns off; `adb shell dumpsys media.camera` shows no client |
