# P001 — Changelog

## 2026-12-23 — The keyboard's published height is read in one place

```text
Design package: "RD-007 Build: TestFlight fixes" (Doc), fix 1
PR/commit:      claude/rd-007-testflight-fixes
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- `publishedKeyboard()` moved from the quick Ask sheet to
  `lib/published-keyboard.ts`. No behaviour change.

### Verification

- `shell/quick-chat/__tests__/keyboard-ride.test.tsx`.
