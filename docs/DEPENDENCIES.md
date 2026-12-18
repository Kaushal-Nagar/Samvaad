# Dependencies

## JavaScript (npm)

| Package | Version | Why |
|---|---|---|
| react-native | 0.89.1 | Framework (New Architecture, Hermes) |
| react | 19.3.0 | UI |
| @react-navigation/native, @react-navigation/native-stack | 7.x | Home → Host / Client navigation |
| react-native-screens | 4.x | Native stack screens (peer of native-stack) |
| react-native-safe-area-context | 5.x | Safe-area insets on edge-to-edge Android |
| mobx, mobx-react-lite | 7.x / 5.x | App state (observable stores, minimal boilerplate) |
| @react-navigation/bottom-tabs | 7.x | Nearby · History · Settings tabs (custom themed tab bar) |
| react-native-svg + lucide-react-native | 15.x / 1.x | Vector icons everywhere (no emoji), radar sweep sector |
| react-native-mmkv (+ react-native-nitro-modules) | 4.x | Synchronous persistent storage: device name, theme override, call history |

Dev: TypeScript, ESLint (`@react-native/eslint-config`), Jest, Prettier, which are the RN template
defaults.

No WebRTC JS library (such as `react-native-webrtc`) is used. All media handling is our own Kotlin.

## Android (Gradle)

| Artifact | Version | Why |
|---|---|---|
| `io.github.webrtc-sdk:android` | 150.7871.10 | Prebuilt Google WebRTC: `PeerConnection`, `Camera2Enumerator`, `JavaAudioDeviceModule`, H.264/VP8 codecs |
| `com.facebook.react:react-android`, `hermes-android` | 0.89.1 | RN runtime |
| AndroidX core (transitive via RN) | – | `NotificationCompat`, `ServiceCompat` |

Platform APIs used directly: `java.net.ServerSocket`/`Socket` (signaling), `android.net.nsd.NsdManager`
(discovery), `ConnectivityManager` (network changes), `AudioManager` (focus and routing), foreground
service.

## Assets

* Poppins (SIL Open Font License), from `google/fonts`. Chosen to fit the AstroKarma brand look.
