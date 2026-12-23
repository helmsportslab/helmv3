# P007 — Changelog

## 2026-12-23 — Coming back to an open chat reads it

```text
Design package: none (Messages fixes, item 32)
PR/commit:      claude/youthful-pasteur-u8jaek
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- A message that lands while the app is out of sight is marked read when you
  come back to that chat at its end. Scrolled up, it stays unread. The thread
  the desktop opens by itself is still not marked.

### Verification

- `messages.test.tsx` (returning to an open chat).
