# P007 — Changelog

## 2026-12-23 — Unread, search and who is on the team

```text
Design package: docs/clubhouse/pages/P007-messages/DESIGN.md
PR/commit:      agent/people-majors (#3187)
Actions:        see config/clubhouse/controls/P007-messages.json
Data impact:    one bell row when a player is taken off a team; no email, no push, no schema
Held items:     none
```

### Changed

- The pinned team chat shows its unread count.
- Search works inside one chat.
- New message lists this team's coaches, and "Whole team" opens the team channel.
- Earlier announcements open in place, 20 at a time.
- Swipe a message to reply; hold it for the menu.
- A player taken off a team is told in the bell, and Messages names the team they
  left.
- A file, event, task or prospect with refused language says why, and a refused
  announcement gives the reason too.

### Not changed

- Ordinary swearing is still allowed.
- Repeating events, travel, tournaments and the names people give themselves are
  handed to the lanes that hold those files.
