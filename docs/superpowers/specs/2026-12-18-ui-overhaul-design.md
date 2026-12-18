# UI overhaul: radar home, Sanskrit device names, history, icons, dark mode

## Goal

Make the app feel like a polished LocalSend-style product in the AstroKarma style:
- radar "Nearby" home and pulsing "Hosting" screen
- a unique Sanskrit device name per phone
- persistent call history
- vector icons only (no emoji or unicode glyphs)
- complete light and dark themes

## Decisions (approved)

| Topic | Decision |
|---|---|
| Home | **Nearby radar is the home tab** (option B). Hosting is opened from a floating "Host a room" button |
| Navigation | Bottom tabs **Nearby · History · Settings**; Hosting, Manual connect and the call layer sit above them |
| Device name | Sanskrit adjective + Sanskrit celestial noun, e.g. "Divya Rohini", "Tejas Surya" |
| Icons | `lucide-react-native` on `react-native-svg`. No emoji or unicode symbols anywhere |
| Dark mode | Follows the system by default; Settings override: System / Light / Dark |

## 1. Theme system

* `src/theme/tokens.ts` defines **two complete palettes** with identical keys, `light` and `dark`:
  `background, surface, surfaceAlt, card, cardBorder, text, textSecondary, textMuted, primary,
  primaryText, primarySoft, accent (mint), accentText, warning, danger, success, divider,
  tabBar, tabActiveBg, tabActiveFg, radarRing, radarSweep, overlay`.
  * Light: base `#FFFFFF`, cards white with `#C7DFFF` border, primary `#7D269F`.
  * Dark: base `#120E1A`, cards `#1A1625` with `#2C2040` border, primary text tint `#D8B4FE`,
    primary fills `#792983`, mint accent kept for CTAs with dark text.
* `ThemeProvider` + `useTheme()` returns `{colors, scheme, fonts, radii, spacing}`.
  `scheme = override ?? Appearance.getColorScheme()`, and it reacts to system changes.
* **Rule:** components never import raw colours. They use `useTheme()`, and styles are built
  with `useMemo(() => makeStyles(colors), [colors])`.
* Status bar style, navigation theme (`DefaultTheme` / `DarkTheme`) and the Android root
  background follow the active scheme.
* The call layer is always dark (the existing call palette), whatever the scheme.

## 2. Device identity

* `src/identity/names.ts`:
  * ~30 Sanskrit adjectives (Divya, Tejas, Shant, Amar, Saumya, Prabha, Veer, Nitya, Shubh,
    Ujjwal, Ananta, Satya, …).
  * 48 nouns, each tagged by kind:
    * 9 grahas, `kind: 'graha'`, with a fixed icon each: Surya→Sun, Chandra→Moon,
      others→Orbit
    * 27 nakshatras, `kind: 'nakshatra'`, icon Star
    * 12 rashis, `kind: 'rashi'`, icon Sparkles
* `generateName()` gives a random pair. `avatarFor(name)` gives `{icon, color}`: the icon comes
  from the noun kind, and the colour is a stable hash into 8 brand-safe colours.
* `IdentityStore` (MobX) keeps the name in AsyncStorage: generated on first launch, editable,
  "Shuffle" button.
* **Protocol additions** (all backwards-safe, optional fields):
  * `join {…, name}`
  * `join_ok {…, name}`
  * NSD TXT attribute `name`
* **Native API additions:**
  * `setDeviceName(name)` is called on startup and whenever the name changes. CallManager
    stores it, puts it in the NSD TXT record and in join / join_ok.
  * Events gain `peerName`: `connectionState`, `incomingCall`, and `hostFound.name`.

## 3. Screens & flow

```
Tabs ─ Nearby (radar) ── tap host ──► connect (inline spinner on the row) ──► "In room" panel ──► Call
     │        └─ FAB "Host a room" ──► Hosting (pulse) ──► incoming call ──► Call
     │        └─ "Enter IP" link ──► Manual connect sheet
     ├─ History
     └─ Settings
Call layer (incoming / outgoing / in-call) overlays everything (as today).
```

* **Nearby:** header with "You are <name>" and a network chip (Wi-Fi state). Below it:
  * Radar: 3 rings, a rotating conic sweep (`Animated` loop, native driver), "You" avatar in the
    centre, and found hosts placed on the rings at a stable angle derived from a name hash. They
    fade and scale in when found.
  * List of found hosts below: avatar, name, room code, IP, Join button.
  * Empty state: "Scanning this network…"
  * When connected to a host, the list is replaced by an "In room with <name>" card with
    *Start video call* and *Leave* buttons, plus a reconnecting state.
* **Hosting:** concentric rings pulsing outward around your avatar (staggered `Animated` loops).
  * Name, "Visible to devices on this Wi-Fi", room code card, IP:port list.
  * Status row: Waiting (orange), "<peer name> joined" (green), "<peer> reconnecting…".
  * "Stop hosting" button (existing back-confirm kept).
* **Manual connect:** bottom sheet (modal screen) with IP, port and room code, keeping the current
  validation.
* **History:**
  * Day sections (Today / Yesterday / date).
  * Filter chips: All · Missed · Outgoing · Incoming.
  * Row: avatar, peer name, direction icon (`PhoneOutgoing` / `PhoneIncoming` /
    `PhoneMissed`), duration or outcome, time.
  * Long-press for "Delete". Empty state with an icon.
* **Settings:**
  * Identity card: avatar, name, Edit (inline TextInput, max 24 chars), Shuffle.
  * Theme segmented control (System / Light / Dark).
  * Signaling port (read-only info).
  * Clear history (with confirm).
  * About (version, "No cloud · peer-to-peer").
* **Call layer:** peer name and avatar on the incoming, outgoing and top-bar views. Control glyph
  text is replaced by Lucide icons: `Mic`/`MicOff`, `Video`/`VideoOff`, `SwitchCamera`,
  `PhoneOff`, `Phone`, `X`.

## 4. History

* `HistoryStore` (MobX) keeps up to 200 entries in AsyncStorage key `@lvc/history`, newest first.
* Entry:
  `{id, peerName, role: 'host'|'client', direction: 'incoming'|'outgoing',
  outcome: 'completed'|'missed'|'rejected'|'no_answer'|'busy'|'failed'|'dropped',
  startedAt, connectedAt?, endedAt, durationSec, endReason}`
* Recorded from `CallStore` transitions:
  * `outgoing`/`incoming` start an entry
  * `active` sets `connectedAt`
  * `ended` closes it, with the outcome mapped from the end reason (`network_lost` → dropped,
    `missed`/`no_answer` → missed/no_answer, `rejected*` → rejected, etc.)

## 5. Dependencies added

`react-native-svg`, `lucide-react-native`, `@react-navigation/bottom-tabs`,
`@react-native-async-storage/async-storage`. Animations use the built-in `Animated` API, so
no Reanimated.

## 6. Testing

* Jest:
  * name generator (format, determinism of `avatarFor`)
  * history mapping of end reasons to outcomes and duration
  * theme palettes have identical keys
  * existing CallStore tests
* Device: both phones, both themes.
  * Screenshots of Nearby, Hosting, History, Settings and the call layer in light **and** dark.
    Check every card, text and border uses its scheme's tokens.
  * Re-run the two-phone call and confirm names appear on both sides and a history entry is
    written on both.

## Out of scope

Avatar photos, multiple rooms or group calls, renaming the peer locally, cloud sync of history.
