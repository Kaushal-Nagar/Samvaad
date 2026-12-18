# UI Overhaul Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Radar "Nearby" home, pulsing Hosting screen, Sanskrit device names exchanged over signaling, persistent call history, Lucide icons and complete light/dark themes.

**Architecture:**
* Theme tokens are delivered through a React context (`ThemeProvider` / `useTheme`). Every
  component builds its styles from tokens.
* Identity and History are MobX stores persisted with AsyncStorage.
* Native `CallManager` gains `setDeviceName` and carries names in join/join_ok and the NSD TXT
  record.
* Navigation: native stack → bottom tabs (Nearby, History, Settings) + Hosting + ManualConnect
  modal. The call layer overlays everything.

**Tech Stack:** RN 0.89 (New Arch), TypeScript, MobX, React Navigation 7 (native-stack + bottom-tabs), react-native-svg + lucide-react-native, AsyncStorage, Kotlin.

Spec: `docs/superpowers/specs/2026-12-18-ui-overhaul-design.md`

---

## File map

| File | Responsibility |
|---|---|
| `src/theme/tokens.ts` | `light` / `dark` palettes (identical keys), fonts, radii, spacing |
| `src/theme/ThemeContext.tsx` | `ThemeProvider`, `useTheme()`, scheme from system + override |
| `src/identity/names.ts` | Sanskrit word lists, `generateName()`, `avatarFor()` |
| `src/store/IdentityStore.ts` | persisted name; pushes it to native |
| `src/store/SettingsStore.ts` | persisted theme override |
| `src/store/HistoryStore.ts` | persisted entries, `outcomeFor()` mapping, filters, grouping |
| `src/components/Avatar.tsx` | coloured circle + Lucide icon from `avatarFor` |
| `src/components/Radar.tsx` | rings + rotating sweep + host nodes |
| `src/components/PulseRings.tsx` | staggered pulse animation |
| `src/screens/NearbyScreen.tsx` | replaces HomeScreen + ClientScreen |
| `src/screens/HostingScreen.tsx` | replaces HostScreen |
| `src/screens/ManualConnectScreen.tsx` | modal IP/port/room form |
| `src/screens/HistoryScreen.tsx`, `SettingsScreen.tsx` | tabs |
| `src/navigation.tsx` | stack + tabs, themed |
| Native: `CallManager.kt`, `NsdHelper.kt`, `SignalingServer.kt`, `P2PCallModule.kt`, `NativeP2PCall.ts` | device name plumbing |

## Task 1: Dependencies
- [ ] `npm i react-native-svg lucide-react-native @react-navigation/bottom-tabs @react-native-async-storage/async-storage`
- [ ] Jest: add `react-native-svg|lucide-react-native|@react-native-async-storage` to `transformIgnorePatterns`; mock AsyncStorage with `@react-native-async-storage/async-storage/jest/async-storage-mock` in `jest.setup.js`.
- [ ] `cd android && ./gradlew :app:compileDebugKotlin` builds.

## Task 2: Names (TDD)
- [ ] Test `__tests__/names.test.ts`:
  * `generateName(() => 0)` gives `'Divya Surya'`
  * every generated name matches `/^[A-Z][a-z]+ [A-Z][a-z]+$/`
  * `avatarFor('Tejas Surya')` gives `{icon:'sun', kind:'graha'}`
  * `avatarFor` is deterministic
  * unknown noun falls back to `'star'`
- [ ] Implement `src/identity/names.ts`:
  * `ADJECTIVES` (Divya first), `GRAHAS` (Surya first), `NAKSHATRAS`, `RASHIS`
  * `NOUNS` = `GRAHAS ++ NAKSHATRAS ++ RASHIS`
  * `generateName(rand = Math.random)`
  * `avatarFor(name)` returns `{icon: 'sun'|'moon'|'orbit'|'star'|'sparkles', kind, color}`;
    the colour is a djb2 hash into `AVATAR_COLORS[8]`
- [ ] Tests pass.

## Task 3: History mapping (TDD)
- [ ] Test `__tests__/history.test.ts`. `outcomeFor(reason, connected)` maps:
  * `network_lost` → `dropped`
  * `missed`, `rejected_local` (not connected, incoming) → `missed` / `rejected`
  * `no_answer` → `no_answer`
  * `busy` → `busy`
  * `error` / `media_error` → `failed`
  * any reason when connected → `completed` (except `network_lost`)
- [ ] Also test that `groupByDay` labels Today / Yesterday / the date.
- [ ] Implement in `src/store/HistoryStore.ts` (pure functions exported). Tests pass.

## Task 4: Theme tokens (TDD)
- [ ] Test: `Object.keys(palettes.light).sort()` equals `Object.keys(palettes.dark).sort()`, and
  every value is a colour string.
- [ ] Implement `tokens.ts` + `ThemeContext.tsx` (Appearance listener, override from
  SettingsStore).

## Task 5: Native device-name plumbing
- [ ] Spec: add `setDeviceName(name: string): void`.
- [ ] Event payloads: `hostFound.name`, `connectionState.peerName`, `incomingCall.peerName`.
- [ ] `CallManager`: `localName` field.
  * Sent in `join {name}` and `join_ok {name}`.
  * Stored as `peerName` when the other side's name is received.
  * Included in `connectionState` / `incomingCall` events.
- [ ] `NsdHelper.register(port, roomId, name)` sets the TXT `name`; resolve reads `name`.
- [ ] `SignalingServer.admit` passes the join message to the listener (for `name`) and `join_ok`
  carries `name` from a provider lambda.
- [ ] Re-register NSD when the name changes while hosting.
- [ ] Compile Kotlin; update `P2PCall.ts` types.

## Task 6: Stores
- [ ] `IdentityStore`:
  * `load()` reads `@lvc/name` or generates and saves one
  * `setName(trimmed 1..24)`, `shuffle()`
  * every change calls `P2PCall.setDeviceName`
- [ ] `SettingsStore`: `themeOverride: 'system'|'light'|'dark'`, persisted as `@lvc/theme`.
- [ ] `HistoryStore`:
  * `load`, `begin(direction, role, peerName)`, `markConnected()`, `finish(reason)`,
    `remove(id)`, `clear()`
  * persists `@lvc/history` (max 200)
- [ ] `CallStore` calls history on `callState` transitions: outgoing/incoming → begin,
  active → markConnected, ended → finish. It also tracks `peerName`.

## Task 7: Components
- [ ] `Avatar` (size, name), `Radar` (hosts, onPick), `PulseRings` (active, color), `IconButton`.
- [ ] Re-theme `Button`, `Card`, `Badge`, `Banner` and `ControlButton` (Lucide icon prop) to
  `useTheme`.

## Task 8: Screens + navigation
- [ ] Nearby, Hosting, ManualConnect, History and Settings per the spec.
- [ ] CallScreen: Lucide icons + peer name/avatar.
- [ ] Navigation: Stack [Tabs, Hosting, ManualConnect(modal)], tab bar themed.
- [ ] Remove HomeScreen, HostScreen and ClientScreen.
- [ ] `App.tsx`: `ThemeProvider`, load stores, status bar per scheme.

## Task 9: Verify
- [ ] `npx tsc --noEmit`, `npx eslint .`, `npx jest`, `./gradlew assembleRelease`.
- [ ] Install on both phones. Screenshot every screen in light and dark (`adb shell cmd uimode night yes|no`).
- [ ] Two-phone call: names shown on both sides, a history entry on both, back behaviour intact.
- [ ] Update README / docs.
