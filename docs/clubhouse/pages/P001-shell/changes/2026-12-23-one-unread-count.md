# P001 — Changelog

## 2026-12-23 — The menu and search say unread messages with their chats

```text
Design package: none (Messages fixes, item 34)
PR/commit:      claude/youthful-pasteur-u8jaek
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- The menu's Messages row is read as "Messages, 5 new in 2 chats", and the
  command search's Messages tile says the same.

### Verification

- `shell.test.tsx`, `glass-search.test.tsx`.
