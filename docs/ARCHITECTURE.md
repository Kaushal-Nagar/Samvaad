# Architecture & signaling flow

## Layers

```mermaid
flowchart TB
  subgraph JS["React Native (TypeScript)"]
    UI["Screens<br/>Nearby · Hosting · History · Settings · CallScreen"]
    Store["Stores (MobX)<br/>Call · History · Identity · Settings (MMKV)"]
    Facade["src/native/P2PCall.ts<br/>typed facade + event decoding"]
    View["P2PVideoView (Fabric component)"]
    UI --> Store --> Facade
    UI --> View
  end

  subgraph Native["Android (Kotlin) · com.localvideocall.p2p"]
    Module["P2PCallModule<br/>TurboModule (codegen spec)"]
    Manager["CallManager (process singleton)<br/>state machine · serial executor"]
    subgraph Sig["signaling/"]
      Server["SignalingServer<br/>TCP ServerSocket :8765"]
      Conn["SignalingConnection<br/>NDJSON · heartbeat"]
      Nsd["NsdHelper<br/>_p2pcall._tcp"]
    end
    subgraph Media["media/"]
      Engine["WebRtcEngine<br/>PeerConnection · Camera2 capturer"]
      Router["VideoRouter / EglProvider"]
      Audio["CallAudioController<br/>focus · routing"]
    end
    subgraph Sys["system/"]
      Host["HostingService<br/>connectedDevice · wake + Wi-Fi lock"]
      Fgs["CallForegroundService<br/>camera|microphone"]
      Net["NetworkMonitor"]
      Notif["IncomingCallNotifier<br/>CallStyle + full-screen intent"]
      Tones["CallTonePlayer<br/>own ringtone / ringback"]
    end
    Incoming["IncomingCallActivity<br/>lock-screen call UI"]
    VM["P2PVideoViewManager<br/>TextureView + EglRenderer"]
    Module --> Manager
    Manager --> Server & Conn & Nsd & Engine & Audio & Host & Fgs & Net & Notif & Tones
    Notif --> Incoming
    Incoming --> Manager
    Engine --> Router
    VM --> Router
  end

  Facade <-- "methods (Promise) / onCallEvent (EventEmitter)" --> Module
  View --- VM
```

* **JS never touches media.** It sends commands and renders state. All camera, audio, sockets and
  WebRTC objects live in Kotlin.
* **One serial executor** (`p2p-call`) owns every state change in `CallManager`. Socket readers,
  WebRTC callbacks and JS calls post onto it, so there are no races between them.
* **Codegen everywhere** (New Architecture): `src/specs/NativeP2PCall.ts` generates
  `NativeP2PCallSpec`, and `src/specs/P2PVideoViewNativeComponent.ts` generates the Fabric view
  interfaces. Native → JS events use the typed codegen `EventEmitter` (`onCallEvent`), not
  `DeviceEventEmitter` string channels.

## Roles

| | Host (Device A) | Client (Device B) |
|---|---|---|
| Signaling | Runs `SignalingServer` (TCP, port 8765, falls back to a free port if 8765 is taken) | Connects by NSD discovery or by manual IP + port + Room ID |
| Admission | Accepts **one** client whose `roomId` matches; others get `busy` | Sends `join {roomId, clientId, resume}` |
| Call | Receives `call_request`, accepts or rejects | Starts the call |
| SDP | **Answerer** | **Offerer** (initial offer and every ICE restart, so offers cannot collide) |

## Signaling protocol

Newline-delimited JSON over one TCP connection. Message types are in
[`Protocol.kt`](../android/app/src/main/java/com/localvideocall/p2p/signaling/Protocol.kt).

| Message | Direction | Payload |
|---|---|---|
| `join` | C → H | `roomId`, `clientId` (per app session), `resume`, `name` (device name) |
| `join_ok` / `join_reject` | H → C | `roomId`, `name` / `reason: invalid_room \| busy` |
| `call_request` | C → H | – |
| `call_accept` / `call_reject` | H → C | `reason: rejected \| busy \| missed \| media_error` |
| `offer` | C → H | `sdp`, `iceRestart?` |
| `answer` | H → C | `sdp` |
| `ice` | both | `candidate {sdpMid, sdpMLineIndex, candidate}` |
| `media_state` | both | `mic`, `camera` (drives the "Muted" and "Camera is off" UI on the other phone) |
| `end` | both | `reason` |
| `ping` / `pong` | both | heartbeat every 3 s; the link is treated as dead after 10 s of silence |
| `bye` | both | graceful close, so the other side knows not to reconnect |

Discovery: the Host registers `_p2pcall._tcp` over NSD with TXT attributes `roomId` and `name`,
so the Client's radar shows the Host's device name before joining.

## Call sequence

```mermaid
sequenceDiagram
  autonumber
  participant C as Client (Device B)
  participant H as Host (Device A)
  Note over H: startLocalServer()<br/>ServerSocket :8765 + NSD register (roomId)
  C->>C: NSD discover _p2pcall._tcp  (or manual IP)
  C->>H: TCP connect
  C->>H: join {roomId, clientId}
  H-->>C: join_ok
  loop every 3 s
    C-->>H: ping / pong
  end
  C->>C: startVideoCall(): camera + mic on, local preview
  C->>H: call_request
  H->>H: incoming-call screen (notification if backgrounded)
  alt Host rejects / 30 s timeout
    H-->>C: call_reject {rejected | missed}
  else Host accepts
    H->>H: camera + mic, PeerConnection
    H-->>C: call_accept
    C->>C: PeerConnection, createOffer
    C->>H: offer (SDP)
    H-->>C: answer (SDP)
    par trickle ICE (host candidates only)
      C->>H: ice
    and
      H-->>C: ice
    end
    Note over C,H: DTLS-SRTP media flows directly between the phones
    C-)H: media_state (mute / camera)
    H-)C: media_state
  end
  C->>H: end   (or H->>C: end)
  Note over C,H: both sides release camera, mic, PeerConnection, audio mode, foreground service
```

## Reconnection

```mermaid
sequenceDiagram
  participant C as Client
  participant H as Host
  Note over C,H: Wi-Fi drops during a call
  C->>C: heartbeat timeout (10 s) → connection "reconnecting"
  H->>H: heartbeat timeout → keeps the room open for the same clientId (30 s)
  C->>C: PeerConnection DISCONNECTED → call "reconnecting", 20 s grace
  loop backoff 1 s, 2 s, 4 s, 8 s … up to 60 s (retries at once when Wi-Fi returns)
    C->>H: TCP connect + join {resume: true, same clientId}
  end
  H-->>C: join_ok (old link replaced)
  C->>H: offer {iceRestart: true}
  H-->>C: answer
  Note over C,H: new ICE pair → call "active" again
  Note over C,H: if nothing recovers within the grace period → end {network_lost}
```

## Video rendering

`P2PVideoView` (Fabric) is a `TextureView` rendered by WebRTC's `EglRenderer`. It is used instead of
`SurfaceViewRenderer` because a SurfaceView cannot be clipped by React Native's
`borderRadius`/`overflow: hidden`, which left the rounded picture-in-picture with square corners. Views and tracks do not reference
each other directly: views register with `VideoRouter` by kind (`local` / `remote`), and the engine
publishes tracks by kind. A view can mount before or after its track exists, and a track is always
unpublished before it is disposed. One shared `EglBase` serves the capturer, the encoder/decoder
factories and all renderers.
