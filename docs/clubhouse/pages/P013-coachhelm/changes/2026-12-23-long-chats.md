# P013 — Changelog

## 2026-12-23 — Ask: a long chat is read in full

```text
Design package: none (root cause HOME-AFTER-2, from the second review of #3164)
PR/commit:      agent/home-saved-rows (built on #3193)
Contract IDs:   none
Actions:        none
Data impact:    none; no database change
Held items:     none
```

### Changed

- Before each answer, Ask reads every saved row of the chat. It read the newest
  300, so people whose messages an older turn had read were no longer asked
  about, and a no since then went unseen. If any page can't be read, the turn
  stops instead of going on without it.
- What the model is sent again is still the newest 300 rows.

### Verification

- `engine/__tests__/long-chat.test.ts`, `left-out-turns.test.ts`. No screen
  changes.
