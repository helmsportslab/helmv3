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
- New message lists this team's coaches, and "Whole team" opens the team
  channel.
- Earlier announcements open in place, 20 at a time.
- Swipe a message to reply; hold it for the menu.
- A player taken off a team is told in the bell, and Messages names the team
  they
  left.
- A file, event, task or prospect with refused language says why, and a refused
  announcement gives the reason too.

### Not changed

- Ordinary swearing is still allowed.
- Repeating events, travel, tournaments and the names people give themselves are
  handed to the lanes that hold those files.

## Messages marked as tests (EAR-C64)

A message with `is_test` set stays out of the open conversation, of what arrives
live, of search, of a group chat's last
line and of every unread count. Still open: a direct chat's last line in the
inbox comes from the database's inbox
function, which does not ask for the mark. Changing it needs a database change,
so it is not in this draft.

## Old CoachHelm notices and the bell (SET-C7)

A CoachHelm notice older than 30 days no longer counts in the bell's unread
number. A message or any other notice counts
for as long as it is unread. Reading the list is unchanged.
