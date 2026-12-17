# P001 — Changelog

## 2026-12-16 — The phone bell sheet no longer pulls focus back out

```text
Design package: none (flaky-test fix)
PR/commit:      agent/fix-bell-flake
Contract IDs:   none new (CH-1811)
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- `shell/Bell.tsx`: the phone sheet takes focus a frame after it starts
  moving only when focus is not inside it already. Before, that late frame
  focused the sheet itself even when the card's headline (BellFocus) or a
  control the person had reached already held focus, so focus jumped back
  to the sheet.

### Why

- CI failed the CH-1811 test on unrelated PRs: on a slow runner the sheet's
  late focus landed after the test had moved focus to the last control, so
  Tab ended on the sheet, not the first control. On a device the headline
  cannot take focus while the sheet is still hidden, so there this only
  matters when focus got in during those frames.

### Verification

- Unit: `__tests__/shell.test.tsx` (CH-1811) now waits for focus to settle
  on the headline. `shell/__tests__/glass-bell.test.tsx` waits for focus on
  the card before pressing a card key (←, →, Space, Enter), and waits past the
  card's exit for ← and →. Each file ran 20 times alone and 40 times under
  parallel load (PR description).
