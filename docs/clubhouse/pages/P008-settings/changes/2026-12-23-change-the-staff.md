# P008 — Changelog

## 2026-12-23 — A head coach can change the staff and cancel invites

```text
Design package: none
PR/commit:      agent/settings-staff-changes
Contract IDs:   CH-8516, CH-8033, CH-8034, CH-8035, CH-8221
Actions:        CTL-P008-133 to 137
Data impact:    calls golf_team_set_coach_role and golf_team_remove_coach (new,
                held); spends an invite's one-time mark to cancel it
Held items:     20261223235500_golf_staff_changes.sql
```

### Added

- Team, Coaching staff: a head coach can make another coach a head coach or an
  assistant, or remove them from the staff. Each one asks first and says what
  changes. Nobody can do it to themselves, so a team keeps a head coach.
- A removed coach loses this team's players, rounds and chats right away.
  Nothing they added is deleted. If it was their last team in the program they
  leave the program too. Their account stays, and an invite brings them back.
- Invites that a coach made stop working when they are removed or made an
  assistant.
- Staff invitations lists the invites that still work, with the role and the
  time left, and each can be cancelled.
- The other coaches get a line in their bell about each change.

### Fixed

- Two quick taps on Request to join say the first request is waiting, instead
  of "Failed to submit request".

### Why

- Settings only listed the staff. A coach who left the school kept seeing the
  players, and an invite sent to the wrong person worked until it ran out.

### Not covered

- A removed coach isn't told in the app.
- An invite that has a link and no code isn't in the list.

### Verification

- `src/clubhouse/__tests__/settings-staff.test.tsx` (desktop and phone);
  `src/app/golf/actions/__tests__/golf-staff-changes.test.ts`;
  `supabase/tests/rls/golf_staff_changes.sql`;
  `src/app/golf/actions/__tests__/join-tells-that-teams-coaches.test.ts`.
