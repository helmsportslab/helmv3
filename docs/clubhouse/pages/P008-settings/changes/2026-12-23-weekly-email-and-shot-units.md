# The weekly email switch and the unit switch say what they do (settings-26, settings-34)

- **Weekly team email.** Before, it showed On for a coach who had never chosen
  it, while the Monday email read the same row as off. Then the first save of
  any CoachHelm setting turned it on without saying so. Now it starts off, only
  this switch turns it on, and Settings, the Monday email and the weekly recap
  read it through one helper (`src/lib/coachhelm/weekly-team-email.ts`).
- The column still starts as true in the database. New rows say off themselves,
  so nothing depends on it. Changing that default is a database change and waits
  for Nick.
- **Shot entry units.** "Distance units" said it changed how every shot is
  shown, but only shot entry follows it. It is now called "Shot entry units",
  and says that the rest of the app shows yards. Showing meters everywhere is
  its own change.
