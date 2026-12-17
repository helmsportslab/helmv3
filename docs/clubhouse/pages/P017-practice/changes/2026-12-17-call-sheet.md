# Practice: the plan builder is one call sheet (RD-001, option A)

- The builder is one page with no steps. Under the title and the plan's
  facts (day and time, place, focus, who's coming) sits one card: the
  session bar ("On time", "15 min left" or "5 min over", with Ends), then a
  row for each block with its start time, length, tone dot, name and lines,
  then Add a block.
- One block opens one editor. On a phone that is a sheet (name, length chips,
  where, drill, coach, note, and for stations the turns, stations and groups).
  On a desk it is the inspector on the right, and Plan details shows when
  nothing is selected.
- Publish is one tap. It starts a 10 second hold with Undo, and the coach
  stays on the builder afterwards. A published plan with edits shows
  "Edited since you published" with Tell players what changed.
- One notice at a time (`pickNotice`): didn't save, offline, stale, fix N
  things (with Show), sending, edited since publish.
- The phone bar holds Back ("Practice"), the save caption, More and Publish.
  The section menu is hidden on the builder only (O-1).
- Day and time is one sheet on a phone and a popover on a desk. Saving moves
  the practice on the team calendar, and a line says so (O-2).
- Rain plan: the switch copies the dry plan; Dry plan / Rain plan picks which
  one you edit; both are checked before publish.
- Empty plan: Add a warm-up, Start from last <weekday> when there is one, and
  the CoachHelm draft link.
- Block sheets and Day and time take the ivory surface, with rows and chips a
  step up. Chips are 36 tall on a phone and 32 on a desk, 8 apart, in the
  primary ink.
- A coach on two stations of one block is one problem, named ("Coach Lin is at
  two places at 2:30 PM."), not a line for each turn and no longer "A coach".
- Preview: `coachhelm-practice-builder?state=` has a state for each package
  picture, `bigtype` included (the XXL Text Size). `notloaded` is the "didn't
  load" state, and `failed` is now a failed save.
