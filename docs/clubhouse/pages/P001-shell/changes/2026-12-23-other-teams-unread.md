# P001 — Changelog

## 2026-12-23 — A coach of two teams sees the other team's unread messages

```text
Design package: none (one number, in the shell's own count)
PR/commit:      agent/other-teams-unread
Contract IDs:   CH-1813, CH-1814
Actions:        getOtherTeamsUnread (read only)
Data impact:    none
Held items:     not seen in a browser yet
```

### Changed

- Messages counts the team on screen only, so a coach of two teams had no sign
  that the other team had written. Each other team now shows its own unread
  number beside its name: in the sidebar's switcher, the account menu and the
  phone's account sheet. A message the coach hid, or one from a person they
  blocked, does not count.
- The number is read as the list opens, never with a page. None shows for 0 or
  for a read that failed. A screen reader hears "Women's Golf, 2 unread
  messages".

### Verification

- `src/app/golf/actions/__tests__/other-teams-unread.test.ts`.
- `src/clubhouse/shell/__tests__/other-teams-unread.test.tsx`.
