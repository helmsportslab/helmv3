# P007 — Changelog

## 2026-12-23 — Someone who left the team stops being alerted, and old chats of two close

```text
Design package: none (Messages fixes, item 40)
PR/commit:      claude/youthful-pasteur-u8jaek
Contract IDs:   none
Actions:        getGolfClosedChats (read)
Data impact:    none; app rule only, no database change
Held items:     none
```

### Changed

- A message alerts only people still on the team: no push, email or bell for
  someone who has left, in a group or a chat of two. A held class push for a
  chat they're no longer in is dropped.
- A chat of two whose two people no longer share a team is read only for both:
  "You no longer share a team, so this conversation is read-only." Text and file
  sends into it are refused. A move between teams of one program keeps it open.
- A read that fails changes nothing: alerts and sends go on as before.

### Verification

- `departed.test.ts`, `golf-message-fanout.once.test.ts`,
  `send-message-closed-chat.test.ts`, `messages.test.tsx`.
