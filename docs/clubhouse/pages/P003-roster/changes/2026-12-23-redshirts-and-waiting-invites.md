# P003 — Changelog

## 2026-12-23 — Redshirts, and the invites still waiting

```text
Design package: docs/clubhouse/pages/P003-roster/DESIGN.md
PR/commit:      agent/people-database
Actions:        CTL-P003-069 (Resend an invite), CTL-P003-070 (Remove an invite)
Data impact:    a held file, 20261223210000: golf_team_members.redshirt and golf_player_invites
Held items:     both, until that file is applied; the page works without it
```

### Changed

- A coach can mark a player a redshirt, from the row's menu, the panel or the
  phone's profile. It counts as out: not one who can play, listed under Out and
  counted by its own word on the team card. It never changes team access, and it
  stays until a coach picks another word.
- Invite players lists who was emailed and hasn't joined, with the day it went.
  Resend sends it again from the day after; Remove takes it off the list.
- Someone already on the team is not emailed an invite, and the sheet says so.
