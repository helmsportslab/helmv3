# One unread CoachHelm notice of a kind (settings-18)

- **The bell stops repeating itself.** Before, every run of a job added a line,
  so ten nights of goal suggestions made ten unread lines. Now a new CoachHelm
  notice updates the player's unread one of the same kind and moves it to the
  top. Notices about a round or a goal only replace one about that same round or
  goal. A notice already read is left alone and a new line is added.
- **Goal suggestions are announced once a week.** The job still refreshes
  suggestions every night, so they stay current. The notice goes out on Mondays
  (UTC, with the weekly summary) and counts what CoachHelm suggested in the last
  seven days and the player hasn't answered.
- If the unread notice can't be looked up, the new one is added as before, and
  the failure is logged.
- `scripts/coachhelm/mark-repeated-notices-read.sql` marks the old repeats read.
  It is a file for Nick, not run, and ends in ROLLBACK.
