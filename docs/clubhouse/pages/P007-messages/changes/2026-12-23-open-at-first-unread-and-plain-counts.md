# P007 — Changelog

## 2026-12-23 — A chat opens where you stopped reading, and its counts agree

```text
Design package: none (the audit's Messages list)
PR/commit:      agent/messages-rest
Contract IDs:   none
Actions:        sendMessage with files (takes "Notify anyway"), conversation files (paged), who left the team (read only)
Data impact:    none
Held items:     old bell rows keep their unread mark until a one-time repair Nick has not said yes to; not seen on a real iPhone
```

### Changed

- A chat opens at the first message you have not read, under a line that says
  "New". The button to the newest message stays. The line went away on
  2026-11-10 to match the approved design; it is back for this one purpose
  (messages-92).
- Coming back to an open chat marks what came in as read (messages-32).
- The line above the list says "5 new in 2 chats", and every unread row shows
  its number, not only group chats (messages-34).
- New message lists everyone on the team. Picking a person you already write
  with opens that chat (messages-36). Changing the kind of message keeps the
  people who are still allowed (messages-42).
- People who left the team get no alerts for its chats. An old chat with one of
  them can be read, with no box to write in (messages-40).
- "Notify anyway" works with files attached (messages-41).
- A chat's list of files goes past 100 (messages-43).
- The leave text says who can add you back, and a player's first screen speaks
  to a player (messages-35).
- The plus and mute menus open like every other menu (messages-47). The desktop
  notice lines up with the title above it (messages-51).
- On a computer, the buttons beside a message go away when the mouse leaves,
  also after a click. They still show with the keyboard (new-messages-4).

### Verification

- `src/clubhouse/__tests__/`, the Messages tests, and `src/lib/notifications/`.
