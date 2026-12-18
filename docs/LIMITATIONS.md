# Known limitations & unresolved issues

## Connectivity

* **Host ICE candidates only.** No STUN/TURN (as the brief requires), so both phones must be able
  to reach each other directly over IP: the same Wi-Fi subnet, or one phone joined to the other's
  hotspot. Calls will not work across NAT, between different subnets, or on networks with
  **client/AP isolation** (common on guest and office Wi-Fi).
* **mDNS/NSD may be blocked** by some routers or enterprise Wi-Fi. Manual IP + Room ID always works
  as a fallback.
* **A Host can be slow to appear.** In one phone-to-phone run, a Client that was already scanning did
  not list a new Host for about 35 s, then found it within seconds after switching tabs (which
  restarts discovery). Cause not yet confirmed. Workaround: switch tabs and come back, or enter the
  IP and Room ID manually.
* **Hotspot host:** WebRTC's Android network monitor does not see tethering interfaces, so by
  default a phone that *is* the hotspot never offers its AP address as an ICE candidate (we
  reproduced this: only cellular candidates were gathered). Fixed by
  `PeerConnectionFactory.Options.disableNetworkMonitor = true`, which makes WebRTC enumerate every
  interface. Cellular adapters are ignored (`networkIgnoreMask`) because calls are LAN-only. The
  Hosting screen lists every LAN interface (e.g. `ap0`, `wlan0`), so pick the one on the shared subnet.
* **IP change during reconnect:** the Client reconnects to the Host's last IP. If the Host's
  address changes (e.g. it moved to another network), the Client has to connect again (NSD will
  show the new address).
* Only one Client per room (1:1 calls).

## Security

* The signaling channel is plain TCP on the LAN, with no authentication beyond the 6-character
  Room ID. Media is encrypted end-to-end by WebRTC (DTLS-SRTP). A production version would add a
  PIN or QR pairing and TLS for signaling.

## Platform / lifecycle

* Android only (iOS was out of scope; the iOS folder is left as the template generated it).
* While a call is backgrounded, outgoing video is paused on purpose (Android forbids background
  camera access). Audio continues.
* **Background hosting** runs in a foreground service with a wake lock and a Wi-Fi lock. Some OEM
  power managers still freeze background apps. Transsion HiOS (Infinix/Tecno/itel) froze the
  process about 5 s after it went to the background (`Hiber/sceneManager: freeze uid`), even with
  a foreground service, a wake lock and a battery-optimisation exemption. The user must allow the
  app once in **Phone Master → App Launch** (Settings → Calls links there). Verified: with that
  allowed, the Infinix works as a background Host.
* **Full-screen call alerts** need the user's permission on Android 14+
  (`USE_FULL_SCREEN_INTENT`). Without it, the call still rings with the CallStyle heads-up
  notification and still opens full screen when the screen is off.
* If the app process is force-stopped, nothing can ring (no cloud push by design).

## Not yet verified

* Behaviour on Android < 8 (minSdk is 24, but testing used modern devices).
* Long calls (> 30 min) for thermal / battery behaviour.
* Wired and Bluetooth headset routes in the audio-output picker (implemented; no headset was
  available). Speaker ↔ earpiece switching is verified.
* Audio-focus interruption (a regular phone call during a Samvaad call → mic muted, then restored)
  is implemented but not exercised on a device.
