# P008 — Changelog

## 2026-12-12 — Preferences › One-key shortcuts (#2874)

```text
Design package: none (issue #2874's proposed fix; WCAG 2.1.4)
PR/commit:      agent/clubhouse-shortcuts-off
Contract IDs:   none new (§20 prose)
Actions:        ACT-P008-SET-ONE-KEY
Data impact:    none (localStorage `ch_one_key_shortcuts` on this device)
Held items:     none
```

### Changed

- This device has a One-key shortcuts row on the desk. It shows only where
  the command layer runs (`useCommandDesktop`). Help text: "G, /, ?, and page
  letters such as N and T. Off leaves ⌘ shortcuts working." (Ctrl off a Mac).
- The switch writes the same device preference as the switch at the top of
  the Keyboard shortcuts sheet. `useDevicePrefs` now returns `oneKey` and
  `setOneKey`. See P001's note of the same day.

### Verification

- `settings-one-key.test.tsx`: the row on the desk, on by default, with the help
  text. Off writes the preference, and the sheet's switch redraws it. No row
  off the desk.
