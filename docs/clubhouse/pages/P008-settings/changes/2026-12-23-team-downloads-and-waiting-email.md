# P008 — Changelog

## 2026-12-23 — A coach's downloads in one place, and a new email that waits

```text
Design package: none
PR/commit:      agent/settings-team-data
Contract IDs:   CH-8003
Actions:        CTL-P008-140 to 145
Data impact:    reads the account's own waiting email; deleting a coach's
                account writes one bell line per other coach of their teams
Held items:     none
```

### Added

- Team ends with "Your team's data": roster, stats, rounds, qualifiers,
  tournaments and practice hours, each a link to the page with its Export. The
  phone lists the five it can export and says the roster is on a computer.
- A coach deleting their account gets "Download your team's data first", which
  closes the question and opens that list. Players don't see it.
- When a coach deletes their account, the other coaches of each of their teams
  get one line in the bell that opens Staff. It doesn't name the person, and a
  failure never stops the delete.
- A new email that hasn't been confirmed shows after a reload and on every
  device, with a key to send the link again.

### Changed

- The waiting line replaces the red notice shown right after asking, since
  nothing has gone wrong.
- Asking again too soon says to wait a minute.

### Why

- No page listed what a coach could take with them, and the delete question
  didn't mention it.
- Joining and removing a coach told the others; deleting an account didn't.
- The page forgot an email change as soon as it was closed.

### Not covered

- There is no Cancel for a waiting email. The sign-in service has none, so the
  line says to leave the link alone. The line goes after a day.
- The old address gets no plain notice, because that is a new email to people.

### Verification

- `src/clubhouse/__tests__/settings-team-data.test.tsx` (desktop and phone).
- `src/app/api/account/delete/__tests__/route.test.ts`.
