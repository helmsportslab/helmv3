# Practice: the plan builder is one call sheet (RD-001, option A)

- The builder is one page with no steps. Under the title and the plan's
  facts (day and time, place, focus, who's coming) sits one card: the
  session bar ("On time", "15 min left" or "20 min over", with Ends; an empty
  plan "3 h open"), then a
  row for each block with its start time, length, tone dot, name and lines,
  then Add a block.
- One block opens one editor. On a phone that is a sheet (name, length chips,
  where, drill, coach, note, and for stations Length chips that decide the turns
  ("3 turns fill the hour"), Turns 15, 20 or 30 min, the stations, the groups
  switch with the split written out, and a turn by turn grid).
  On a desk it is the inspector on the right, and Plan details shows when
  nothing is selected. The desk matches A_d_loaded and A_d_edit: no
  Inspector/CoachHelm toggle, Who's coming and a block's stations are compact
  lists whose rows open a page (groups; a station's place, drill, coach and
  note), stations reorder by their grips, and CoachHelm opens in the
  inspector's place from "Ask CoachHelm to change it". The top bar drops the
  shell's CoachHelm key, bell and gear on this page only.
- Publish is one tap. It starts a 5 second hold with Undo, and the coach
  stays on the builder afterwards. A published plan with edits shows
  "Edited since you published" with Tell players what changed.
- One notice at a time (`pickNotice`): didn't save, offline, stale, fix N
  things (with Show), sending, edited since publish.
- The phone bar holds Back ("Practice"), the save caption ("Saved", "Draft"),
  More and Publish.
  The header has no status line: the title, then day and time, place, focus
  and who's coming in the primary ink ("9 players, 2 coaches, groups A, B and
  C"). "Publishes Fri 9 AM" is in the desk caption and the More menu.
- "Ask CoachHelm to change it" sits under the plan and opens the CoachHelm box.
  The section menu is hidden on the builder only (O-1).
- Day and time is one sheet on a phone and a popover on a desk, with "Move the
  calendar event too" (on; "Players see the new time on their calendar."). Off,
  Save waits and one line says the time can only change with the calendar (O-2).
- Rain plan: the switch copies the dry plan; Dry plan / Rain plan picks which
  one you edit; both are checked before publish.
- Empty plan: Add a warm-up, Start from last `<weekday>` when there is one, and
  the CoachHelm draft link.
- Block sheets and Day and time take the ivory surface, with rows and chips a
  step up. Chips are 36 tall on a phone and 32 on a desk, 8 apart, in the
  primary ink.
- A coach on two stations of one block is one problem, named ("Coach Lin is at
  two places at 2:30 PM."), not a line for each turn and no longer "A coach".
- Preview: `coachhelm-practice-builder?state=` has a state for each package
  picture, `bigtype` included (the XXL Text Size). `notloaded` is the "didn't
  load" state, and `failed` is now a failed save.
- Phone bar: while a send is held the key reads Published on the ivory pill and
  the caption steps aside (A_p_sent); from XXL Text Size the caption is left
  out (A_p_big). "Ask CoachHelm to change it" comes after Rain plan on a phone
  (A_p_many). The sending card is pale green with a green hairline.
- A long name sets greedy in two lines on the phone (A_p_long), 31 apart.
- Desk inspector: Delete block is a dark text row (A_d_edit); Duplicate block
  and Move between turns stay (the desk has no other way to do either).
- Side by sides with the design, every state, and the contrast table:
  `docs/clubhouse/pages/P017-practice/evidence/rd-001/`.
- No flag: the call sheet replaces the step builder outright (Nick, 17 Dec
  2026: one page per route). `LegacyBuilder`, `LegacyBlockSheet` and
  `LegacyBuilderSkeleton` are gone, and their controls are tombstoned in
  `config/clubhouse/controls/P017.json`.
