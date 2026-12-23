# P007 — Changelog

## 2026-12-23 — Unread is said one way, and every unread row has its number

```text
Design package: none (Messages fixes, item 34)
PR/commit:      claude/youthful-pasteur-u8jaek
Contract IDs:   none
Actions:        none
Data impact:    the badge reads also answer how many chats hold unread messages
Held items:     none
```

### Changed

- The menu, the command search and the desktop list's line all say "5 new in
  2 chats" (`lib/unread-line.ts`). The list counted chats, the others messages.
- Every unread row and pinned tile has its number: direct chats and single
  messages too, a chat only marked unread as 1. A muted chat's number is quiet
  and stays out of every total, as it stays off the badge.

### Verification

- `unread-line.test.ts`, `owner-picks.test.tsx`, `inbox-unread-unit.test.ts`,
  `shell.test.tsx`, `glass-search.test.tsx`,
  `messages-badge-hidden-conversations.test.ts`.
