# P001-shell — Changelog

## 2026-12-12 — One-key shortcuts can be turned off (#2874)

```text
Design package: none (issue #2874's proposed fix; UI_CONSTITUTION Article VIII, WCAG 2.1.4)
PR/commit:      agent/clubhouse-shortcuts-off
Contract IDs:   none new (P001 §20 prose, P008 §20 prose)
Actions:        ACT-P008-SET-ONE-KEY (P008 WIRING)
Data impact:    none (a device preference in localStorage, `ch_one_key_shortcuts`)
Held items:     none
```

### Changed

- A device preference, One-key shortcuts, on by default
  (`shell/command/one-key.ts`). Two switches show it: one at the top of the
  Keyboard shortcuts sheet, and a row in Settings › Preferences › This device
  on the desk. The sheet's line now reads "Single keys work anywhere except
  while you are typing. Shortcuts with ⌘ always work." (Ctrl off a Mac).
- `interpretKey` takes `letters`. Off, G, `/` and `?` return `none`. Cmd or
  Ctrl with K, comma or a digit still work, and so does Esc.
- Every page letter now goes through `usePageKeys(page, keys, letters)`
  (`shell/command/page-keys.ts`): Home N, Calendar N and T, Live R, and a
  CoachHelm read's J and K. It applies one guard (`pageLetterAllowed`: no
  modifier, no repeat, no key already used, not in a field, a dialog, menu or
  list, no modal open, the preference on). It listens only where the command
  layer runs (`CH_COMMAND_DESKTOP`). The page also registers the keys for the
  sheet, so Live and the read page list theirs now.
- Live's R used to skip only text fields. It no longer fires with focus on a
  dialog's button.

### Why

WCAG 2.1.4 (Level A) asks that a person can turn single-character shortcuts
off. Speech input, a switch, or a brushed keyboard could jump sections or open
New event. The page letters also fired on an iPad without a hovering pointer,
where no sheet lists them.

### Verification

- `shortcuts.test.ts`, `command-layer.test.tsx`, `page-keys.test.tsx`,
  `live-refresh-key.test.tsx`, `settings-one-key.test.tsx`, plus the Calendar,
  Home and read page tests, which now run their letters on a desk.
- Playwright WebKit at 1440 × 900 against `/clubhouse-preview/settings?section=preferences`
  (screenshots in the PR). Not checked on a real iPad with a keyboard.
