# Shared pieces — 2026-12-16 — native premium pass (held for an App Store build)

## 2026-12-16 — the iPhone app's system features and a haptics pass

```text
Design package: docs/clubhouse/MOBILE.md, "Native pieces Clubhouse owns"
PR/commit: agent/ios-native-premium (draft; held until Nick decides whether it rides in the 2.0 submission)
Contract IDs: none new
Actions: none new
Data impact: none (one read: /api/calendar/events/<id>/ics?format=json, with the calendar file's access)
Held items: everything native needs an App Store build and a device pass
```

### Changed

- The shell bridge: the page's typed client of contract v1 (`src/lib/native/helm-shell.ts`) over a native
  `helmBridge` handler. A build announces what it answers at document start (`window.__helmNative.caps`), so
  capabilities.ts reads each one synchronously and it is true exactly where the Swift is. Older binaries: no
  handler, no calls, web behaviour unchanged.
- Home Screen quick actions by role and the app icon's unread-messages badge (`shell/NativeShellSync.tsx`), both
  cleared on sign-out (`lib/sign-out.ts`).
- App Shortcuts for Siri, Spotlight, Shortcuts and the Action button (`ios/App/App/App.swift`): each opens a screen
  as a universal link does, through `DeepLinks.tsx`.
- Keep the screen on while scoring (on by default, never in Low Power Mode), with a Settings › This device row shown
  only on a build that has it.
- Handoff of the signed-in screen to the person's Mac or iPad.
- Calendar: Subscribe opens Calendar's Subscribe prompt in the app (NA-5); Add to Calendar opens iOS's New Event
  sheet filled in (NA-6, iOS 17+), from the event's `?format=json` form.
- Haptics: `holedUnder` (holed, then one bright tap) for a hole finished under par; v2 `holed` and `posted`
  patterns (a stronger roll and stroke); the Core Haptics engine no longer gets stuck after a background race, and an
  idle auto-shutdown keeps its players; launch ticks skip Low Power Mode; the binary announces its kinds
  (`window.__helmHaptics`), so the page sends `holed` to a binary that predates `holedUnder`.

### Why

- The ask (2026-12-16): the native iPhone details that make the app feel premium, and a second look at haptics.
  NA-5 and NA-6 are the owner's picks of 2026-12-03.

### Verification

- Unit: helm-shell, add-to-calendar (web and app), the ics route's JSON form, event-draft, sign-out,
  NativeShellSync, keep-awake, motion-haptics; `scripts/ios/haptics-math-test.mjs` (91) and launch math (47).
- `tools/ios/bin/helm-ios verify --quick`: lint, build and launch on the Simulator.
- Needs a device pass: every haptic, quick actions, Siri phrases, Handoff, the badge, keep-awake, both calendar
  sheets.
