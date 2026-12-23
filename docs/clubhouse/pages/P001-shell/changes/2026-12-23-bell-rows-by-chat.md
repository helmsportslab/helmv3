# P001 — Changelog

## 2026-12-23 — The bell shows one row per chat

```text
Design package: none (Messages fixes, item 67)
PR/commit:      claude/youthful-pasteur-u8jaek
Contract IDs:   none
Actions:        markNotificationRowsRead (write, own rows)
Data impact:    opening a chat's row sets read_at on each of its unread bell rows
Held items:     none
```

### Changed

- Chat messages are grouped: "Varsity team, 14 new" with the newest words. A
  chat of two is named by the sender. Opening the row marks all of them and
  opens the chat, which starts at the first unread (item 92).
- The count reads up to 500 unread message rows, not only the 30 on the page.
- The briefing counts the messages, not the rows.

### Verification

- `bell-number-and-older-summary.test.ts`, `glass-bell.test.tsx`,
  `notification-teams.test.ts`.
