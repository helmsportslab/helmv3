# P004 — Stats (team): changelog

## 2026-10-21 — Phone Team stats figures no longer roll

```text
Design package: none (owner rule: no digit rolling)
PR/commit:      see git log (claude/clubhouse-no-digit-rolling)
Contract IDs:   CH-4703
Actions:        none
Data impact:    none
Held items:     none
```

Owner rule, already applied on Qualifiers: no count-up and no digits rolling.
The phone's strokes gained figure under the legs and each player's SG were
Number Flow numerals. They are now plain tabular text written at once
(`formatSigned`, a true minus), and the hidden copy beside the rolling one is
gone. Replays 1bff7a784 and c2710104e onto main.

## 2026-10-21 — CoachHelm verdict loop on the focus areas (chs-11)

```text
Design package: none (supercharge 04 example 11 and layout 5)
PR/commit:      claude/coachhelm-verdict-loop
Contract IDs:   none
Actions:        none
Data impact:    none on the team page
Held items:     none
```

The shared stats files (`StatsPlayer.tsx`, `StatsPlayerPhone.tsx`,
`stats.css`, the new `FocusLoop.tsx`) change for the player page only:
with `coachhelm_verdicts_v1` on, a focus area draws its target, progress
and verdict. The team page is unchanged. See the P005 entry of the same
date.

## 2026-10-22 — Player pages carry a CoachHelm count line (see P005)

```text
Design package: none (spec D, coach dashboard parity)
PR/commit:      claude/coach-parity-bridges
Contract IDs:   CH-5215 (P005)
Actions:        none
Data impact:    reads only (counts of visible CoachHelm reads; no exposure recorded)
Held items:     none
```

### Changed

- The stats route loads the CoachHelm read counts for a player's Game detail
  (`loadStatsReads`) and passes them down; no change to the team page itself.
  The wording and behavior are in P005's changelog.

## 2026-10-21 — Player by leg grid is reusable (coach Home parity)

```text
Design package: none (coach dashboard parity, spec B)
PR/commit:      claude/project-thread-icincd
Contract IDs:   none
Actions:        none
Data impact:    none (same rounds, same cuts; the grid is built by `teamGrid`)

## 2026-10-21 — Goals on the player's Development tab (see P005)

```text
Design package: none
PR/commit:      claude/project-thread-eitv8h
Contract IDs:   none (P005's)
Actions:        none (P005's)
Data impact:    none
Held items:     none
```

`screens/stats/` gained `GoalSheet`, `Goals` and `goal-words`, used by the
player profile only. Nothing on Team stats changed. Logged on P005.

## 2026-10-21 — Leg grid bars, hover card kept off the figures, Last round fixed

```text
Design package: none (owner, 2026-10-21: "these sliders are hard to read")
PR/commit:      claude/project-thread-d87uyy
Contract IDs:   none
Actions:        none
Data impact:    none (each grid row gains `last`, the newest scored round in the
                window, from the rounds the page already loaded)
Held items:     none
```

### Changed

- The player by leg grid moved out of `loadTeamStats` into an exported
  `teamGrid`, and `sgLegs` is exported, so coach Home reads the same four legs
  the Stats page does. Output is unchanged; the Stats tests pin it.

- Each leg cell draws a bar from a strong zero line to the player's value on the
  grid's one scale (loss left in amber, gain right in green), with a 2px tick at
  the team median, in place of the 4px dot on a hairline. A key above the grid
  names the bars, the tick and the scale ("Full bar is ±N strokes"). Contrast is
  computed from the tokens by a test: bars, zero line and tick hold 3:1 and the
  numbers 4.5:1 on the cell, the chosen column, the worst-loss wash and both,
  light and dark.
- The player hover card on the grid read "Last round —" for every player: the
  grid rows never carried a last round. They now do, and the card shows it.
- On the grid the hover card opens under the player's name cell and is never
  wider than it (`within` on `PlayerPeek`; up to the usual 328px), so it does
  not cover the numbers or bars beside it, even in the 200px player column the
  grid allows at its 760px minimum. In a narrow cell its keys wrap onto a
  second row. Other peeks are unchanged.
- Preview: `/clubhouse-preview/stats?state=demo` shows the Demo University
  fixture.
- Missing-work audit rows (par-17, chs-56, par-19, doc-13):
  - A coach's player Stats page has a CoachHelm button next to Message and
    Schedule 1:1 (`coachhelm?player=`), the same page Roster's View insights
    opens.
  - Each leg figure on the team grid opens that player's Game detail on the
    matching section (`?player=&tab=game#gm-tee`, `-approach`, `-short`,
    `-putting`); the name still opens the profile. On a player's Overview, a
    pinned leg offers "See approach in game detail" (decisions Q12). On a
    desktop the page scrolls to the section once the Game detail tab is in; on
    the phone, which draws one section at a time, the address picks that
    section and scrolls to it (see P005).
  - The goals empty state no longer sends a player to a page that loops back
    ("Goals you and your coach set show here"; a coach reads "{name} has no
    goals yet"). Setting goals is still Fairway-only.
  - Team stats already printed (the audit row missed `@media print` at the foot
    of stats.css); the leg grid's 760px minimum cut Total and Trend off the
    sheet, so it now narrows on paper. The new key prints; the cell links do
    not.

## 2026-10-21 — Range in rounds, shared putt bands, old charts removed (stats visuals 7)

```text
Design package: none (stats visuals follow-ups; decision Q5 in the stats visuals
                log)
PR/commit:      claude/project-thread-d87uyy
Contract IDs:   none (wording: switch label, "vs previous N")
Actions:        none
Data impact:    none (Last 5 and Last 20 cut the same loaded rounds; putt bands
                cut at the same edges)
Held items:     none
```

### Changed

- The range switch reads Last 5, Last 10, Last 20, Season and Qualifiers. Last
  10 is still the default and leaves the address as it was; Last 5 and Last 20
  add `?last=5` or `?last=20`. Everything that said "previous 10" says "previous
  N" for the cut in force (the tape, the strokes gained chip, the Window figure
  on the header). Earlier-rounds wording ("Comparing starts at 13 rounds")
  follows N.
- Team putting by distance counts its bands from `lib/golf/putt-make.ts` (the
  cut Fairway, the calculator and CoachHelm share), not a copy. Band edges and
  counts are unchanged; a test pins it.
- Removed the unused `FigureCards`, `ScoreBoardTrend`, `LegRoute` and
  `FieldTable` and their styles (`.ch-board`, `.ch-route`, `.ch-ft`): the figure
  tape, the round trend, the strokes gained bars and the ranked dot plot
  replaced them, and nothing imported them. CH-4604 and CH-5604 (a new window's
  figures crossfade) lived only in `FigureCard`, so the bridge registry now
  lists them reserved; the tape and the profile's figures change in place.
- Phone (820px and below): the switch's segments grow from their own label
  widths (`flex: 1 1 auto`), not equal shares, so "Qualifiers" is no longer
  clipped beside 5, 10 and 20 at 390px (fixer, PR #2257; screenshots in
  `stats-visuals/screenshots-2257/`). Preview:
  `/clubhouse-preview/stats?state=last20`.

### Known limit

- Every Last N reads the same rolling year as Last 10 (Q-122). Last 20 and the
  20 before it need forty rounds in the last twelve months; a player with fewer
  gets a shorter previous stretch, and none under 23 ("Comparing starts at 23
  rounds"). The read is not widened for Last 20.

## 2026-10-20 — Team ranking dot plot (stats visuals 5)

```text
Design package: none (stats visuals plan, spec 4.5, decision Q10)
PR/commit:      uncommitted (local/stats-pr5-rank)
Contract IDs:   40101, 42001 (wording)
Actions:        none
Data impact:    grid rows gain spread (from rounds already read)
Held items:     none
```

### Changed

- New "Who gains and loses" section (`TeamRank`) after the figures and the
  trend, before the leg cards and the grid: a ranked dot plot, one row per
  player, one figure at a time from a compact menu (strokes gained, each leg,
  scoring). Each dot is the player's mean with a whisker of one standard
  error ("likely range"); a dashed line is the team's mean; zero is the
  stronger grid line on strokes gained.
- Rows are in order of the dot. A player closer than one standard error of
  the difference to the head of the run above shares its rank ("T3") and
  keeps their order (`rankWithTies`; a chain of near neighbors does not stretch
  a tie). Better is to the right for every figure; the scoring
  average runs the other way and says "lower is better" once in the caption.
- Floors follow `sampleState`: an early read is a hollow dot with no gain or
  loss color and a note naming who; under the show floor a player's row sits
  below the axis with "Needs 3 rounds" (5 for around the green and putting)
  and no dot or rank.
- A pointer, a tap or the arrow keys read a player in the line above
  ("Sofia Alvarez · +1.2 a round · T1 of 6 · 10 rounds · likely range +0.5
  to +1.9 · team −0.5"); a tap or a key pins and announces it and shows
  "Open player"; a second tap on the pinned row, or Enter, opens the player.
- Phone: the same plot as an inset panel between strokes gained by leg and
  Players, with 44px rows, short names ("Theo M.") and the native menu.
- The grid ledger stays as the table view and the CSV export.
- Data: each grid row carries `spread` (whole rounds and the standard error
  of the mean for strokes gained, each leg and the scoring average) from the
  player's per-18 round values in rounds the loader already reads; the
  pooled spread under five rounds. No query, table or migration change.

## 2026-10-20 — No visible change (stats visuals 6)

```text
Design package: none (stats visuals plan, piece 6; entry in P005)
PR/commit:      uncommitted (local/stats-pr6-mix)
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- Nothing on the team page. `stats.css` lost the old scoring mix rules
  (`ch-mix`, `ch-zmix`) and gained `.ch-sv-mix-*`, and `charts.tsx` lost
  `ScoreMix`; the team page used neither.

## 2026-10-20 — No visible change (stats visuals 4)

```text
Design package: none (stats visuals piece 4; the page entry is in P005)
PR/commit:      uncommitted (local/stats-pr4-putt)
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- Nothing on the team page. `MakeCurve` and `MakeRows` left `charts.tsx` for the
  player profile's `PuttBands.tsx`, and `stats.css` gained the `.ch-sv-pb-*`
  block and lost the unused `.ch-mk` rules, both files this page shares with the
  player profile. Team putting (rings on desktop, bars on the phone) is its own
  component and is unchanged.

## 2026-10-20 — No visible change (stats visuals 3)

```text
Design package: none (stats visuals plan, piece 3; the page's own entry is in P005)
PR/commit:      uncommitted (local/stats-pr3-trend)
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- Nothing on the team page. `stats.css` gained the stats-owned `.ch-sv-rt` block
  and `OverviewZones` and `StatsPlayerPhone` draw the new trend; the team page
  keeps its own interactive `TeamTrendChart` and `ScoreLine` is not used by it.

## 2026-10-20 — Honest deltas (stats visuals 2)

```text
Design package: none (stats visuals plan, section 4.6 and 7; decision Q4)
PR/commit:      uncommitted (local/stats-pr2-deltas)
Contract IDs:   none
Actions:        none
Data impact:    none (no query, table or migration changes)
Held items:     none
```

### Changed

- Every change on the team page (the figure tape, the lead chip, the phone
  hero and figure rows) is green or amber only when it is larger than one
  standard error of the difference, and reads "Better than previous 10" or
  "Worse than previous 10". Otherwise the signed number stays in neutral ink
  with "No clear change vs previous 10". A change with no standard error gets
  no colour.
- The loader adds an `se` beside each figure's existing delta, from the
  rounds it already reads (no new query): strokes gained and score use the
  paired players' rounds with the pooled spread below five rounds, greens and
  scrambling their per-round rates, putts and birdies only from five rounds.
- A tape caption that is not "vs previous 10" ("Tour averages 66%", "Eagles
  not counted") moves to the note line under the change's words.
- On the preview team, scoring and greens read as clear changes; strokes
  gained, putts, scrambling and birdies read "No clear change".
- The leaderboard's form word (Improving, Steady, Slipping) follows the same
  rule through `formStatus`, so it agrees with its form line.

## 2026-10-20 — No visible change (stats visuals 1)

```text
Design package: none (stats visuals plan, piece 1; the page's own entry is in P005)
PR/commit:      uncommitted (claude/stats-visuals-ofvosr)
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- Nothing on the team page. The strokes gained bars moved from `charts.tsx` to
  `SgBars.tsx` and `stats.css` gained the stats-owned `.ch-sv-*` block, both
  files this page shares with the player profile. The team page still draws its
  own leg grid and tabs.

## 2026-10-19 — Team stats: putting beside the bests, no top bars

```text
Design package: none (owner: a visual pass on Stats and CoachHelm)
PR/commit:      see git log (agent/clubhouse-stats-coachhelm-visuals)
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- Team putting and Season bests stay two columns down to an 860px canvas
  (was 1080px). A 1280 window with the sidebar open is about 950px wide,
  where the putting rings sat alone with half the row empty.
- The 3px coloured bar across each figure card's top is gone. The change
  under the number already says better or worse; a status is a dot or a
  word. Its own commit, so it reverts cleanly (the owner's call left open on
  #2202).

### Verified

WebKit at 390, 834, 1024, 1180, 1280 and 1440: no sideways scroll in the
default, empty, partial and filtered states.

## 2026-10-19 — Team stats on an iPad: the tape in two rows and a leaderboard that fits

```text
Design package: none (complete-and-elevate plan, lane W4c)
PR/commit:      see git log (agent/clubhouse-complete)
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- Tablet tier (821 to 1180px, `stats.css` end block): on a canvas under 721px
  the five-figure tape takes two rows (three, then two) instead of five 110px
  cards whose figures overlapped their changes. Under 861px the leaderboard's
  leg grid drops its 760px minimum width and narrows the leg columns, so it no
  longer scrolls sideways on an 834px portrait or a 1024px Pro.

### Why

- An iPad portrait with the sidebar open leaves a 618px canvas; the page was
  tuned from about 860px up. 1181px and wider is unchanged.

### Verification

- WebKit, touch, 834x1194 / 1024x768 open and folded; the leaderboard's
  scrollWidth equals its clientWidth at both; the rules sit in a `screen and
  (821px to 1180px)` media query, so 1181px and wider and print do not match
  them.

## 2026-10-19 — Stats you can read like a scorecard (L6a)

```text
Design package: none (complete-and-elevate plan, lane L6a)
PR/commit:      uncommitted (agent/clubhouse-complete)
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed (2026-10-19, L6a)

- Putting rings: upright labels with the make rate right-aligned, and leaders
  that no longer cross or run through a label.
- The Par swatch in the scoring key has a hairline ring.
- The Scrambling dial has a reference tick like Greens' dial. The Tour has no
  overall scrambling figure, so the tick is the previous window's rate, the same
  one the change under it is measured against.
- A tape figure with no data (an em dash) drops its unit, its "vs previous 10"
  caption and its coverage note.
- The strokes-gained trend's axis ticks use the shared signed formatter (a true
  minus, an explicit plus, a plain 0).
- Print: Team stats prints as plain pages: controls gone, a head line with
  GolfHelm, the team and season and the day, white and light even from dark
  mode, each section whole on its sheet, rules and fills in ink, and the desktop
  view kept at paper width.

## 2026-10-18 — Pickers and controls: filter date range

```text
Design package: none (complete-and-elevate plan, lane L2)
PR/commit:      uncommitted (agent/clubhouse-complete)
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed (2026-10-18, L2 pickers and controls)

- The browser's own date and time inputs are gone. The filter's From and To
  (each with Clear; To opens on From) shows the value as the app writes it ("Thu
  15 Oct 2026", "3:30 PM") and opens a month (dates) or a list by the quarter
  hour (times): a popover under the field on desktop, a bottom sheet on the
  phone. On desktop the field stays typable ("10/15", "oct 15", "tomorrow",
  "fri"; "3p", "1530") and says "Try 10/15, oct 15 or tomorrow." when it can't
  read what was typed. Today carries a dot, the chosen day is the segmented
  control's lit chip, days outside the range are off, and arrows, PageUp and
  PageDown, Home and End and Enter work in the grid. The saved value is the same
  `yyyy-mm-dd` / `HH:mm` string as before.

## 2026-10-18 — Wave 10: the first run's next step

```text
Design package: none (wave-10 first-run review)
PR/commit:      uncommitted (polish review, agent/fairway-fixes-polish)
Contract IDs:   CH-4310
Actions:        none
Data impact:    none
Held items:     none
```

### Changed (2026-10-18, wave-10 first run)

- The first run (CH-4310) is a client file ('use client'), so the server
  StatsTeam no longer passes its icon across the boundary; the real route
  crashed on desktop with no round all season.
- With nobody active on the roster, CH-4310's step is Invite players (Roster's
  invite sheet), as on Home and CoachHelm; View roster stays otherwise.
- Phone: the eyebrow reads "7 active players · countable rounds only", as the
  desktop does, and the first run with no round in any window drops the
  window switch it had nothing to switch to (older rounds keep it).

## 2026-10-18 — Wave 8: premium details, Filter and Export on the edge

```text
Design package: none (wave-7 premium details review)
PR/commit:      uncommitted (polish review, agent/fairway-fixes-polish)
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed (2026-10-18, premium details)

- Desktop: Filter's icon starts on the column's edge
  (`.ch-btn--flush-start`) and Export's label ends on the head's content
  edge (`.ch-btn--flush-end`); the phone filter bar is unchanged.
- Team strokes-gained chart: ticks, week dates, Best and the scrub label are
  set at 14.5 units on its 900 unit canvas (about 11px at 1280, were 8.5px);
  `padL`/`padR` make room for "−1.5" and the last date.
- Phone hero figure: tracking eased to −0.035em, so "73.6" no longer reads
  "736" (the same value as Home and Rounds).
- Hero decimals sit in their own span (`withPointSpan`): the phone hero, the
  desktop strokes-gained card's lead and a game's lead figure.
- Phone: the filter button is drawn 40px with the window switch's 14px radius,
  level with its track; the shared button reach keeps a 44px tap.

## 2026-10-18 — Wave 5: a team with no rounds gets the first run

```text
Design package: none (wave-5 first-use and round-flow review)
PR/commit:      uncommitted (polish review, agent/fairway-fixes-polish)
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed (2026-10-18, first run)

- A team that has never posted a round sees the first run (CH-4310) in the
  default window too, not "No 18-hole rounds in this window yet"
  (CH-4301). Qualifiers keep CH-4302.

## 2026-10-18 — Wave 4: Dynamic Type for the phone's text

```text
Design package: none (wave-4 Dynamic Type brief)
PR/commit:      uncommitted (polish review, agent/fairway-fixes-polish)
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed (2026-10-18, Dynamic Type)

- `stats.css`: the team page's phone text (head, the figures' labels and
  captions, panel heads, notes, rows, legs, putting bands, the round filter)
  is set in `calc(N * var(--ch-type-k))`, so it follows the iPhone's Text
  Size up to XXL. The round's three rows keep their 60px at the default size
  and grow when a label wraps (`min-height`, `padding-block` 8px), so
  "Greens in regulation" no longer runs into the putts row at XXL.
- Left fixed on purpose: the figures (scoring average, strokes gained, the
  row and leg values), the chart's axis text, and the desktop canvas's rules
  (not drawn on the phone).
- At XXL (390 wide) the unscaled text drops from 104 to 45; the rest is the
  shared shell (`ch-strip`, `ch-seg`, `ch-avatar`) and the figures. At the
  default size every value is the same pixel.

### Verification (2026-10-18, Dynamic Type)

- WebKit (Playwright, dev preview, 390): the scale 1 screenshot is
  pixel-identical to before; at XXL no overflow or overlap.
- `npm run test:file` on `stats-geometry.test.tsx` (asserts the row's
  `min-height: 60px`) and `stats-parity.test.tsx`.

## 2026-10-18 — Wave 3: a champagne ring on the strokes-gained card

```text
Design package: none (wave-3 accessibility review, items 4)
PR/commit:      uncommitted (polish review, agent/fairway-fixes-polish)
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed (2026-10-18, accessibility: card ring)

- The strokes-gained card's end row takes a champagne focus ring on its green
  (`.ch-root .ch-sgt__end`, so its 0 offset now applies too): 1.25:1 to 6.53:1
  light, 4.46:1 to 6.53:1 dark.

### Verification (2026-10-18, accessibility: card ring)

- WebKit (Playwright, dev preview, 1280): ring contrast light and dark,
  close-up checked.

## 2026-10-18 — Wave 3: the head on the shared line

```text
Design package: none (wave-3 design review, items 5)
PR/commit:      uncommitted (polish review, agent/fairway-fixes-polish)
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed (2026-10-18, page-head line)

- On desktop the page head sits on the shared line: the main takes
  `--ch-page-gutter` (40px) at its sides and `--ch-page-head-top` (34px) above
  the head (tokens.css), and keeps its own max width, so at 1280 and below the
  title holds still between tabs. The eyebrow sits 2px lower than the shared
  one, so the top gives 2px back.

### Verification (2026-10-18, page-head line)

- WebKit (Playwright, dev preview): every full-head tab title (Home, Hub, Stats,
  Calendar, Settings, Qualifiers, Rounds, Classes, CoachHelm) at y 156 (156.9 on
  Rounds) at 1280 and 1440, and at x 284 at 1280; at 1440 a page narrower than
  the canvas still centres (Home x 320, Settings 340, CoachHelm 290). Loading
  states keep the loaded head line. At 1024 the same line holds where a page's
  narrow layout does not take over (Settings keeps its 16px); at 390 every main
  keeps its phone padding.
- `clubhouse:check`, `typecheck:fast` and eslint pass. `clubhouse:css` exits 1
  on five `shell.css` findings (lines 3743 to 3822) from earlier work, none in
  this change.

## 2026-10-18 — Wave 3: the phone trend says the window, a true minus

```text
Design package: none (wave-3 design review, items 18)
PR/commit:      uncommitted (polish review, agent/fairway-fixes-polish)
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed (2026-10-18, trend wording and best SG)

- Phone, scoring trend: a flat trend reads "Flat across the window.", as the
  desktop's strokes gained trend says, where it said "these rounds"
  (`StatsTeamPhone.tsx`).
- Best SG round is written with `formatSigned`, so a zero round reads "0.0"
  rather than "+0.0" (`data/stats-team.ts`).

### Verification (2026-10-18, trend wording and best SG)

- `npm run test:file` on `stats-team.test.tsx` and `stats-bestcard.test.tsx`.

## 2026-10-18 — Polish: putting distances keep their unit

```text
Design package: none (wave-2 states review rows; no new pattern)
PR/commit:      uncommitted (polish review, agent/fairway-fixes-polish)
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed (2026-10-18, states review)

- The putting note joins each distance to its unit with a no-break space
  ("5–10 ft", "3 to 5 feet"), so a narrow line never strands "ft" (`notes.ts`).

### Verification (2026-10-18, states review)

- `npm run test:file` on the page's tests, `clubhouse:check`,
  `typecheck:fast` and eslint pass. `clubhouse:css` exits 1 on five
  `shell.css` findings from commit 3730926bb, none in this change.

## 2026-10-17 — Polish: the team in the eyebrow, the baseline label clear

```text
Design package: none (polish review rows; no new pattern)
PR/commit:      uncommitted (polish review, agent/fairway-fixes-polish)
Contract IDs:   none
Actions:        none
Data impact:    reads golf_teams.season (an existing column, as Roster reads it)
Held items:     none
```

### Changed

- The head's eyebrow is the team and its season ("Varsity · Fall 2026"), as
  Roster's, where it was "Team / Performance": it repeated the breadcrumb in a
  slash used nowhere else. The line under the title drops the team name it now
  repeats ("7 active players · countable rounds only"); `loadTeamStats` reads
  `golf_teams.season`.
- Desktop trend: when the team's line ends on the baseline, the baseline's
  label moves to the left end, so "The Tour baseline" is no longer printed
  under the end figure (`StatsTeamIslands.tsx`).
- "vs. previous 10" reads "vs previous 10", as Home says it
  (`data/stats-team.ts`, `data/stats-common.ts`).
- Tabular figures restored (review row 18): 69 rules in the shared
  `stats.css` that set `font` on a figure (tape, legs, board, filter counts,
  phone figure rows) now set `font-variant-numeric: tabular-nums` after it,
  since the shorthand reset what `.ch-num` gives. The 64px heroes keep
  proportional figures.

### Verification

- `npm run test:file` on the page's tests, `clubhouse:check`,
  `clubhouse:css`, `typecheck:fast` and eslint. The WebKit pass is the
  coordinator's.

## 2026-10-17 — Figures checked against production on the same rounds; birdies and putts fixed

Every Team stats figure was run beside the Fairway Team stats page over the same
rounds: its own code (the page rendered as a server component, its board's
pooling), on fixtures (`stats-production-parity.test.ts`) and on every
production team's rows (9 teams with active players, read-only dump, 2026-10-17;
the opt-in pass in the same file).

- **Birdies per round no longer counts eagles** (`stats-team.ts`, `birdiesOf`).
  Production counts holes one under par; Clubhouse added eagles, so 11 of 20
  team-window pairs showed up to 0.13 a round more. Now 0 of 20 differ. The
  card's line reads "Eagles not counted"; Season bests' Most birdies counts the
  same holes.
- **A round with no putt recorded has no putts figure** (`stats-common.ts`,
  `cachedPutts`). Production's round totals write 0 putts for such a round and
  the Fairway pages leave it out; Clubhouse averaged it in as a 0-putt round. No
  production round is like that today (0 of 769), so no number moved; the
  fixture test fails without it.
- **Matched with no change:** greens, scrambling, putts, rounds with their holes
  (0 differences in 20, 19, 20 and 27 pairs), and each player's scoring average
  and strokes gained once the rules below are set aside.
- **Differ on purpose (unchanged):** a round posted as a total only counts in
  scoring (Q-123: 3 team and 21 player pairs, one team, 7 players); strokes
  gained needs three whole rounds (24 player pairs where production shows a
  value from 1 or 2 rounds); with both lengths in, a nine-hole round counts half
  (5 team and 18 player pairs, up to 0.39 and 1.60 strokes, all in the
  Both-lengths pass).

## 2026-10-17 — A player on Team stats goes to their own Stats

Readiness audit (2026-10-17): Team stats is coach-only, and whoever the
dashboard draws as a player (no coach row, or a coach row whose dashboard role
resolves to player) stood on "not rebuilt" at `/golf/dashboard/stats/team`:
the frame dropped the page, so neither its `redirect()` nor the Fairway
fall-through ran. The page now sends them to Stats (`redirectToClubhouse`)
and the address is on the frame's aliased list. Checked in Chrome as a player:
`/stats/team` lands on `/stats`. Test: `alias-frame.test.ts`.

## 2026-10-16 — The rolling figures are text until a hand is on the legs (phone)

Nine Number Flow elements (each its own shadow root, measuring itself) mounted
with the page, in or right after a switch's long frame. In `StatsTeamPhone` they
are the same text until pointerdown or focus lands on the leg rows, the only
control that changes them (`FlowLive`); pointerdown comes before the click, so
the first pick still rolls. No visible change, so no before and after captures;
the phone team page was not captured and not measured on a device.

## 2026-10-16 — A switch to Stats on the phone renders the first screen, then the rest

A switch to coach Stats was the slowest section switch: a 74–76ms frame
(WebKit, production build, phone), against about 40ms for the others.

- **The chart sizes itself after layout.** Recharts' ResponsiveContainer read
  the plot's box as it mounted, which laid out the whole arriving page inside
  the switch (28ms at 4x CPU, Chromium). TeamTrendChart now takes its size from
  a ResizeObserver alone and draws when the observer answers; the page already
  holds the plot's box and its summary, so nothing moves.
- **The legs, players and putting render a frame later.** They start below the
  first screen (the legs at 802px of 852), and their rolling numbers, peeks and
  rows were most of the frame. On a switch they render once the page's first
  frame is painted (`useArrivalPainted`); a hard load and its hydration render
  everything at once, as the server did.
- With both, the switch's worst frame is 38–43ms, the same as the other
  sections. The chart draws at full width, all five sections are there after a
  switch and after a hard load, and the page has no hydration error.

## 2026-10-14 — Back from a player returns the team list to where it was

A player's stats are the same route with `?player=`, so the shell's scroll
memory (RouteFrame, keyed by route) saw one page: Back from a player opened the
team list at its top (Simulator). The frame now keys scroll memory by the
`?player=` screen too (`scrollKey`), without remounting the route; it applies to
both roles and to CoachHelm's `?player=`.

## 2026-10-14 — A window tap re-renders the switch, not the page

- **The phone's window switch reads the frame itself** (StatsTeamIslands
  `PhoneWindowSwitch`): the phone page read the shown window, so each tap of
  Last 10, Season or Qualifiers re-rendered the whole page and its charts inside
  the click (Simulator audit: 40ms of click handling, 48ms to the next paint, a
  122ms frame gap). The pill still moves on the tap; the figures change when the
  new rounds land, as before. Re-measure on the next preview.

## 2026-10-12 — `/stats/team` follows the dashboard role

The old Team stats address opens Clubhouse Stats only when the gate is on for
the coach and the
dashboard layout's role (`getGolfDashboardRole`) is the coach's. Fairway, the
page's own access checks and the gate-off path are unchanged.

## 2026-10-08 — Desktop: trend first, on a deep-green stage

```text
Design package: owner direction "premium sleek, visual first and trend first", then "more premium, contrast and cool widgets"
PR/commit: agent/clubhouse-premium-backlog
Contract IDs: CH-4204 to CH-4206, CH-4311, CH-4312, CH-4401 (no new codes)
Actions: ACT-P004-CHANGE-WINDOW, ACT-P004-OPEN-PLAYER (unchanged)
Data impact: none to the schema (no migration). Each team figure now carries a `key` and its weekly `series`, read from rounds the loader already has.
Held items: none
```

### Changed (desktop)

- The trend is the page. The window's strokes gained (or scoring average) is set
  large over a wide weekly line on a
  deep-green stage: ivory line, a wash that glows green above the baseline and
  gold below it, the baseline dashed in gold
  and labelled, and the players faint behind. A pointer on the plot reads the
  week under it (the nearest week with a
  value, so the newest always reads).
- Under the figure: the best week, the latest week and how many weeks beat the
  baseline (par in the scoring lens), each
  worked out from the weekly line and the loader's reference, never typed in.
  Par is the average score less the average
  to par.
- The five other figures are one tape on a faint green band between gold rules:
  value, change, context and a weekly line
  at one height and scale rule (a line always reads up as better), with a dial
  at the corner for the figure's own
  reference: a ring with the Tour's mark for greens and scrambling, birdies as
  holes of 18, putts against two on every
  green, and the scoring average as its distance from par.
- The figure cards (`FigureCards`) are no longer used on Team stats; the player
  page keeps them. Figures are found by
  `key`, not by place in the list.
- Polish pass: the wash is a gradient that is strongest at the line and fades
  into the baseline (mint ahead, gold
  behind); the latest value is called out on the line and the best week is
  marked; each player in the list carries a
  bar from the reference on one scale; the tape's weekly lines fade out under
  the line; a faint contour texture and a
  gold hairline finish the stage. Text on the stage is at least 7:1 and on the
  tape band at least 8.9:1 (measured).
- The skeleton draws the same: the stage, then five tape cells.
- The strokes gained headline keeps CH-4311 (no rounds with shots) and CH-4312
  (no earlier rounds: the headline says so
  instead of a change).

## 2026-10-08 — Phone: direction A, native analysis, with the kit interactions

```text
Design package: owner-chosen direction A (hand mockup "Team stats, native analysis") + the stats kits prototype's interactions
PR/commit: agent/stats-a-kits
Contract IDs: CH-4204 to CH-4207, CH-4303, CH-4305, CH-4306, CH-4401, CH-4703, CH-4805 (no new codes)
Actions: ACT-P004-CHANGE-WINDOW, ACT-P004-OPEN-PLAYER (unchanged)
Data impact: none (same loader and fields)
Held items: none
```

### Changed (phone direction A)

- Phone only; desktop Team stats is unchanged. The page is recomposed, not
  re-sourced: same loader, window
  change, filter sheet, notices, empty and failure states, and catalog codes.
- The head is the team's context line in plain sentence case (it was
  letter-spaced) over a 34px large title.
- One hero figure: the scoring average at 64px with its change and what the
  loader says it is against, and
  where it sits against par (the stat line's par gauge, as words); its trend
  sits directly under it. Readings
  under the trend and the groups hold two lines, so a wrap never moves what
  follows. The trend is Recharts on its own chunk (never loaded on desktop): the
  mean dashed, lower
  scores higher, a finger on it reads a round day; the page keeps the written
  reading and the 340:120 box.
- Greens, putts and scrambling are an iOS inset group (no chevrons: nothing to
  open), each with its reference
  where the data has one; the hole-coverage line sits under the group.
- Strokes gained by leg: the chosen leg's team figure rolls (Number Flow) over
  the legs and team total as rows
  with bars on the data's own scale. The rows are the leg picker (Base UI Tabs,
  vertical, a sliding wash); one
  selection tick per pick. Team total is the window's mean, never the legs
  summed.
- Players keep Avg and SG; on SG they rank by the chosen leg and each value
  rolls to it. Picking a leg moves the
  sort to SG.
- Team putting is an inset group with the Tour mark explained in its note.
- The phone skeleton draws the new geometry (head, controls, hero, trend box,
  the round, strokes gained) from
  the same fixed CSS heights.

### Why (phone direction A)

- The owner chose direction A plus the kit's interactions for the phone Team
  stats (2026-10-08).

### Verification (phone direction A)

- stats-team, stats-geometry, strokes-gained, stats-player, stats-parity,
  large-title and the reduced-motion
  coverage tests; clubhouse:css; typecheck. No browser or device screenshots in
  this change (none recorded in
  VERIFY); skeleton geometry is set from fixed CSS heights, not measured in
  WebKit.

## 2026-10-08 — Premium pass: the ledger grid, one scoring axis

Approved by the owner on 2026-10-08 (P004-A1; findings D1, D4, D6, D7).

- **The ledger grid (A1).** "Where each player gains and loses" is a ruled
  ledger, not 28 tinted boxes: hairline rows, right-aligned tabular figures
  coloured by sign, a hairline track under each with a tick at the team's median
  for that leg and a dot at the player's value. The chosen leg is a 2px column
  rule and a 4% wash; the worst losing leg in a row keeps an 8% amber wash.
- **Rows are divs (D4).** `role="row"` moved off the link; the name is the link
  and its hit area covers the row, so the whole row still opens the player.
- **One scoring axis (D1).** Every scoring chart puts lower scores higher and
  says "Lower is better" (the phone's ScoreLine, the desktop trend's caption).
- **Loading (D6, D7).** The preview's loading state draws the phone's own
  skeleton on a phone, and every skeleton keeps a hidden h1.

## 2026-10-08 — Copy: typographic apostrophes

Team stats writes its apostrophes as ’: the export's failure (CH-4001), the
window's and filter's offline refusals (CH-4901), shared with the profile, the
trend's strokes gained note ("The team’s strokes gained are …") and the no-team
page (CH-4309, the route's). The catalog quotes them as shown, with the crash
titles.

## 2026-10-08 — The empty window is the page's empty state; failures and crashes told once

Fixes from the states audit, on desktop and the phone:

- no rounds in the window (CH-4301) or no qualifier rounds (CH-4302) is the
  whole page body, so it is now the page's empty state, not a section's: the
  medallion (a chart, or the qualifiers' medal), the title, its sentence and
  Show the season as the one primary action. On desktop it sits under the
  framed head with its own air; the section card around it is gone;
- when two or more parts fail (team figures, team putting, the longest putt),
  the page says so once under the head with one Try again (CH-1209), and each
  part keeps only its notice's title. One failed part keeps its own notice;
- a failed rounds read (CH-4201) is the page's failure (CH-1211) as its whole
  body: the brick medallion, "Team rounds didn’t load", one sentence and Try
  again first, instead of a notice over a blank page;
- the notices' Try again now says so while it runs, and their titles end
  without a full stop;
- on the phone a player row's press tint waits a beat after the finger lands
  (CH-1606), so a scroll that starts on a row never flashes it; the window
  switch and the Avg / SG switch glide and land in one frame with reduced
  motion (WebKit as an iPhone at 390);
- sections that crash together (CH-4204 to CH-4208) are told once under the
  head (CH-1210, the page's sections one `SectionGroup`), with one Try again
  that tries them all, and each keeps only its title;
- on the phone the head's eyebrow is 12px, the phone text floor, as the kit's
  PageIntro draws it (the skeleton's line moves with it);
- a filter that matches no round (CH-4313) leaves the whole body empty under
  the filter row, so it is the page's empty state too: the filter glyph's
  medallion, "No rounds match these filters", its sentence and Clear filters
  as the one primary action. The profile's (CH-5320) stands in for a tab's
  content beside Development, so it stays a section's.

New tests: stats-team.test › CH-1209 (several and one, desktop and phone),
CH-4301 as the page's empty state on desktop and the phone, CH-4201 as the
page's failure, CH-1210 for sections that crash together;
stats-filter-ui.test › CH-4313 as the page's empty state, CH-5320 as a
section's.

## 2026-10-08 — phone: Mobile clubhouse pass

Team stats on the phone follows the Coach Home "Mobile clubhouse pass" board
(round 3, "fewer containers, one feature card"). The page is the parchment
sheet with no white cards:

- it opens on the Ledger's page intro: "Varsity · 7 active · countable rounds"
  as the eyebrow under the engraved double rule, Team stats in the bold
  condensed sans (it was a regular-weight display title);
- the four figures sit between hairlines as the Ledger's figure row, values in
  the bold sans, each still drawn against its reference;
- Scoring trend, Strokes gained by leg, Players and Team putting are sections
  flush under their double rules, the caption under each title so a long one
  never pushes the title onto two lines;
- the players are rows on seams, on the section's edge, that tint on press;
- a filter that matches nothing is the empty state alone on the sheet.

The window switch, the filter and the sort keep their material. The empty bars
panel holds the loaded section's new height (258px), and the skeleton draws the
new head. Desktop is unchanged.

## 2026-10-07 — The trend brings a player forward; a leg re-sorts the grid in place

Pointing at a player's name or line, or tabbing to the name, brings their line
forward in green, drawn over the others, while the others fade back to 0.2, all
over quick; moving away returns to the chosen player, and a press chooses them,
as before (CH-4601). Each line takes the pointer along a 12px band. Choosing a
leg keeps the card's ring and now settles the re-sorted grid in with its column
ringed (base in, quick out) instead of the rows jumping (CH-4602). A grid row
presses with the row press tint. New tests: stats-team.test › CH-4601, CH-4602.

## 2026-10-07 — The trend crossfades between measures

Switching the trend between Strokes gained and Scoring now crossfades the plot
with a 6px rise (CH-4603, the shared `Swap`), where it used to swap in one
frame. With reduced motion it is instant.

A window change also crossfades each changed figure to its new value
(CH-4604).

## 2026-10-07 — Team stats on the Ledger

On desktop, the strokes gained chart, the leg trends, the player grid, team
putting and season bests are no longer cards. Each is a heading over the
engraved rule, with its body flush on the canvas, and the sections are spaced
further apart. Headings are in the heavy sans. The phone is unchanged.

## 2026-10-07 — Gauges directly under the words

At full width the gauges sat at the foot of each figure, so the supporting
figures had a gap of about 80px between their words and their drawing. Now:

- **Values:** every value sits on the lead's 48px line, sharing its baseline.
- **Gauges:** every gauge follows its words directly, so all six share one line.
- **Lead note:** the lead's note ("vs Tour · 58 rounds with shots") moves below
  its gauge.

The rows layout below 900px is unchanged. Measured in WebKit at 1440, 1300, 1180
and 1000, the row holds its height (248px) and nothing moves between loading and
loaded.

## 2026-10-07 — Chart card titles in the serif

The yardage cards' titles (`YardagePage`: Scoring, Strokes gained by leg, Team
putting, and "Jonah vs. team") were a 15px semibold sans next to serif panel
titles. They now use the display serif (`--ch-type-serif-s`), with any digits in
the sans (`SerifText`).

## 2026-10-07 — Scoring trend mean label off the line

On the phone, the scoring trend's "Mean" label sat on the line. It now goes in
the first corner the line keeps clear of (right end above, right below, left
above, left below), with an ivory halo as a backstop.

## 2026-10-07 — Phone figures on the stat line

On the phone, the four team figures were bare numbers in one white sheet. They
now sit on the stat line, as on the desktop: no surface, a gilt rule above,
seams between the columns, and a row of gauges under them (par, the Tour's
greens mark, 36 putts, scrambling 0–100) closed by a second gilt rule. The
skeleton holds the gauge row's 39px.

## 2026-10-07 — Every figure drawn against its reference

The owner's rule is no bare numbers. Each figure on the stat line now carries a
small gauge under its words:

- strokes gained from the Tour's zero;
- the scoring average from par;
- greens along 0–100% with the Tour's mark;
- putts against two on every green (36);
- scrambling along 0–100%;
- birdies as holes out of 18.

The references come from the data, and a figure with no value draws nothing. The
gauges sit at the foot of each figure, so the line keeps one baseline. Below
900px they sit between the words and the value, aligned down the list. Reserves
are re-measured: the lead row is 248px above 900px and 208px full width, with no
shift at 1440, 1300, 1180 or 1000.

## 2026-10-07 — Strokes gained lead folded onto the stat line (#2160)

PR #2160's lead layout is merged into this branch. Strokes gained still reads
first, with a larger value. The five supporting figures no longer share a card:
they sit on the stat line beside the lead, divided by the same engraved seams.
The lead reserves are re-measured with the stat-line padding: 212px at the
widest canvas and 171px full width. Measured in WebKit at 1440 and 1000, the
title, figures and trend card tops don't move between loading and loaded.

## 2026-10-07 — Loading reserves re-measured

The figure line's reserves (`--ch-fg-h`) are re-measured for the stat-line
padding (+4px). The loading title takes the serif title's 53px line, and the
trend card's head the serif title's 95px. Measured in WebKit at 1440 and 1000:
the title, figures and trend card tops don't move.

## 2026-10-07 — Figures as a stat line, legs on the page, serif titles

The owner called the figure row "card heavy", then said "even worse" when a
single sheet was placed around it. The figures (`.ch-fg`, which Team stats, a
player's stats and the player profile share) now have no surface at all. They
sit straight on the page, divided by engraved seams, between two fine gilt rules
like a printed stat line. The four strokes-gained legs are one selector set the
same way: quiet tiles, with the chosen leg a soft green key. The page title and
the card and section titles are set in the display serif.

PR #2160 also changes `FigureCards` (the strokes gained lead); it is folded in
above.

## 2026-10-06 — Smooth scroll and materials

In-page jumps on the phone player stats view ease through the shared smooth
scroll helper and stay instant with reduced motion.

<!-- clubhouse:release-audit:start -->

## 2026-10-06 — Smoothness repair

The shared segmented indicator uses zero-duration motion when disabled.

See [repair evidence](../../../clubhouse/SMOOTHNESS_AUDIT.md).
Normal styling and approved handoffs remain unchanged. Physical-device
verification and durable writes are still pending.

## 2026-10-06 — Whole-app release audit

Reconciled page purpose, design acceptance, contract status, wiring and
verification against the current flagged implementation. Indexed 5 mapped
actions and 4 overlay/control call sites in the [all-page
audit](../../../clubhouse/ALL_PAGE_AUDIT.md#p004-stats-team). Approved handoffs and
contract IDs are preserved; runtime gaps stay explicit.
<!-- clubhouse:release-audit:end -->

## 2026-10-06 — Strokes gained leads the figures

The premium audit's P1 for this page: six equal floating cards gave the page no
first read. On the owner's choice (lead and supporting), Team SG per round now
sits on its own card with a 48px value, and the five supporting figures share
one quieter surface divided by hairlines. Below a 900px canvas the supporting
figures become rows (label and change left, value right) under a full-width
strokes gained card. The loading skeleton draws the same layout, and the held
heights were re-measured so the page below does not move when the figures land
or the window changes. Values, deltas, notes, catalog codes and the player
profile's figures are unchanged. See VERIFY.md for the measurements.

## 2026-10-06 — Motion import path moves to `motion/react`

```text
PR/commit:      #2153 (agent/deps-ui-upgrade)
Design package: none; no visual or behavior change
Contract IDs:   none
Data impact:    none
Held items:     none
```

Dependency upgrade only. `framer-motion` 13 is replaced by the `motion` 14
package, so this page's animation imports change from `framer-motion` to
`motion/react`. The animation API, durations, curves and reduced-motion gating
are unchanged; Motion 14 only removed internal compatibility APIs this tree
never used.

## 2026-10-02 — Keep charts steady when the period changes

The measured phone Season switch moved the charts up by 64px: the comparison
row and hole-coverage line disappeared. Both now retain their compact space,
matching the desktop's existing hold behavior. Unavailable comparisons and
coverage stay empty and hidden from assistive technology; no zero is invented.
Metric values, filters, sample rules and card materials are unchanged.

The team suite passed 53/53 with one worker, including a period-change
regression for absent and restored comparisons and coverage. See VERIFY.md
for baseline geometry and the follow-up measurement boundary.

The measured team loading handoff now uses the same line-sized header,
44px controls, comparison and coverage slots, responsive chart frame and
panel minimums. At 390px its trend origin and height match loaded content
exactly. Skeleton shapes remain decorative with the existing loading label.
The focused geometry suite passes 11/11; see VERIFY.md for width boundaries.

## 2026-10-02 — Readable figures on the narrowest phones

```text
Design package: existing team Stats phone summary
PR/commit:      codex/clubhouse-design-fidelity (working tree after c1e81e0fe)
Contract IDs:   none changed
Actions:        unchanged
Data impact:    none; CSS only
Held items:     physical Safari and text-zoom verification
```

At 320px, the four-column card split Scrambling in the middle of the word.
Below 361px the same card now places its four figures in two columns. Labels
keep their 12px phone floor, values stay 20px, and all colors, material, data
and order remain unchanged. At 375px the original four-column layout remains.

WebKit before/after geometry and visual checks passed at 320 and 375px; see
VERIFY.md. No component, action or metric calculation changed.

## 2026-10-02 — Phone stats filter date fields reach 44px

```text
Design package: owner's mobile boards; shared Stats filter sheet
PR/commit:      codex/clubhouse-design-fidelity (working tree after 83b9990)
Contract IDs:   none changed
Actions:        existing filter choices only
Data impact:    no endpoint or schema changes
Held items:     physical iPhone Safari and native date-picker validation
```

The phone From and To fields now have a 44px minimum height, up from 38px.
Desktop retains its 38px fields. Existing 30/34/36px drawn buttons already
have 44px effective targets through the shared pseudo element; WebKit hit
checks confirmed those extensions and non-overlapping adjacent targets.

## 2026-10-02 — Intuitive improvement: easier phone filter activation

```text
Design package: owner's mobile boards; Intuitive Software Design IMPROVE mode
PR/commit:      codex/clubhouse-design-fidelity (working tree after cca081c)
Contract IDs:   none changed
Actions:        existing event reply, acknowledgment and task state; none added
Data impact:    no endpoint or schema changes; local fixtures and mocked writes for verification
Held items:     intended-user validation, physical Safari and real-account read-back
```

The phone filter now has an explicit 44×44px target, keeping the existing
control, label and window choices. WebKit measured the target at 375, 390 and
430 with zero horizontal overflow. Window-change, empty and failed data behavior
is unchanged.

Evidence and practical limits: `VERIFY.md` and the scoped intuitive
secondary-screen report.

## 2026-10-02 — Team stats: clearer card spacing and material depth

```text
Design package: design/handoff/ (owner's mobile boards and depth.css)
PR/commit:      codex/clubhouse-design-fidelity (working tree)
Contract IDs:   none changed
Actions:        none changed
Data impact:    none
Held items:     physical iPhone Safari and signed-in production data verification
```

Phone stats now use the shared layered sheet surface, 16px section spacing and
card padding. Figure captions have a readable line height and can wrap when a
narrow screen needs it. All values, filters, chart data and missing-data states
are unchanged.

Verification: WebKit iPhone 13 populated layouts at 375, 390 and 430, plus
empty/failed states at 390. Before/after screenshots and practical limits are
recorded in VERIFY.md.

Newest first. Earlier history is in `docs/clubhouse/PROGRESS.md` (verification
log and decisions).

## 2026-10-01 — Page performance: fewer round trips, a page that keeps its shape across windows

```text
PR/commit:      agent/swap-audit (09870b6d6, 26cf82b2c, 2b3e64862, 169f17833, a5cc23b30, 9000315b7, 6e78c0dc3)
Design package: none (no new element; the held cards and the caption line add a little height in some windows)
Contract IDs:   none new (CH-4402, CH-4401 behaviour unchanged)
Actions:        none
Data impact:    none; same figures, same reads, in fewer round trips (`loadTeamStats`, `loadLongestPutt`)
Held items:     none
```

- **Issue.** (1) The loader read in three round trips, but the shot reads paged
  a thousand rows at a time one after another, and the season's longest putt
  read every putt of the season to find one. (2) Choosing a window moved the
  page: the figure cards were 213, 183 or 172 px tall, the hole-coverage line
  came and went, and the trend plot was 302 px tall, or 263 when fewer players
  had rounds in the window. (3) The route skeleton's cards were 179 px and its
  trend card 313 px against 213 and 419 loaded, so the page moved when it
  landed.
- **Fix.** The round figures, the window's putts and the longest putt are read
  together after the rounds, and a long read asks for its pages in growing
  batches after the first (2, then 4, then 8 at a time: a three-page read is two
  round trips instead of three, a six-page one three instead of six;
  `fetchAllRowsTogether`, same contract; asking for the row count with the first
  page measured slower, so it is not asked). The longest putt is one row
  from the database (made, 0 to 120 ft, the longest), asked in chunks of 200
  rounds and compared across them. The cards hold the height of their fullest
  layout in every window (the change chip with its words wrapped under it, the
  strokes gained note on two lines; two across, the narrow layout), the caption
  line is always there (empty when no note is shared), and the trend plot is as
  tall as the team's players whichever have rounds, the empty window included
  (its list keeps its top when it shortens). On the phone the empty trend keeps
  its chart frame, an empty strokes gained panel the height of the bars, and
  the putting reading holds two lines. The skeleton draws the same heights
  (the card has one height variable per layout, shared with the held card; one
  more band at a 901 to 940 px canvas, where two cards' words take a third
  line), the caption line and the trend card's head, plot and note. Tapping a
  player row shows the page's hairline while the profile loads
  (`LinkPending`).
- **Not done, on purpose.** Nothing is cached across requests, users or teams,
  and other windows are not prefetched: a window is a heavy server render and
  a stale figure is worse than a 250 ms wait. The phone's figure strip still
  drops its change line in a window with no earlier window (F-43), so the page
  below moves 16 px between Last 10 and Season; that is an owner decision (the
  line held blank undoes F-43's "no empty band").
- **Checked.** `stats-team-reads.test.ts` (waves; the longest putt is one row,
  chunks of 200 across 450 rounds; a failed longest-putt read leaves the best
  out), `paging.test.ts`, `stats-geometry.test.tsx`, `stats-team.test.tsx`
  47/47; measured with `npm run clubhouse:perf` (PROGRESS.md, "Page performance
  (2026-10-01)"). Server time at 1280, median of three alternating passes: cold
  395 to 305 ms, a tap from Home 425 to 292, the Qualifiers window 190 to 119,
  Last 10 318 to 211; Season did not move (180 to 188, inside the spread; 168 to
  193 at 390). Cards, strokes gained table and head land within 1 px of the
  skeleton (the table landed 79 px lower than drawn). Raw layout shift on a
  switch at 1280 was 0.023 to 0.026 and is 0.001 to 0.003; at 390 Qualifiers
  went 0.110 to 0 and Last 10 0.128 to 0.042, with Season still 0.042 (the
  coverage caption, 54 px).

## 2026-10-01 — "vs. previous 10" compares the same players (Q-112)

```text
PR/commit:      agent/swap-audit (#2111)
Design package: none (no visual change)
Contract IDs:   none new
Actions:        none
Data impact:    none; `loadTeamStats` (scoring, greens, putts, scrambling, birdies, strokes gained)
Held items:     none
```

- **Issue.** The team's change pooled every player's newest ten against the
  previous ten of only the players who had one, so a player with no earlier
  rounds moved the trend by joining.
- **Fix.** Each change compares the window's rounds of the players who also
  have a previous ten against that ten; the figure itself still reads the
  whole window (owner, 2026-10-01).
- **Checked.** `stats-team.test.tsx` 47/47, including the Q-112 case.

## 2026-10-01 — Phone to the board; smooth window changes (F-54, F-55)

```text
PR/commit:      agent/swap-audit
Contract IDs:   CH-4402 (behaviour refined, row unchanged)
Data impact:    none
```

- **Fix.** Changing the window no longer flashes twice and jumps: a live page
  that goes busy keeps its content (the skeleton fade-in applied to it too), and
  the first-paint reveal plays once per page instead of again when the busy
  state ends. The window switch moves on the tap; only the figures dim, and the
  header and switch stay crisp.
- **Fix (phone).** The board's figure strip, panel titles, green notes and bar
  colours; captions no longer drawn at figure size; a change that rounds to zero
  is neutral.

## 2026-09-30 — Last 10 across seasons; total-only rounds count (Q-122, Q-123)

```text
PR/commit:      agent/swap-audit
Contract IDs:   none new (the contract's intro states the rule)
Data impact:    none (reads only; no migration)
```

- **Issue.** Last 10 stopped at the season start (1 August), so Demo's Cole,
  with 3 rounds this season and 13 tournaments before it, read as 3 rounds. And
  his two qualifiers posted as totals (25 and 26 September) were in no figure at
  all.
- **Fix.** Last 10 is each player's ten newest countable rounds in any season,
  with "vs. previous 10" the ten before them, read from a rolling 12 months back
  (`lastTenFloor`); Season and Qualifiers stay this season. A round posted as a
  total only counts in the scoring and in no hole-level figure; each hole-level
  card says "Hole stats from 8 of 10 rounds" when that is fewer than the
  window's (a note under the card; under the figures on the phone), and its own
  count replaces the window's.
- **Checked.** Cole's real rounds: Last 10 is 10 rounds (was 3), Season 5 (was
  3), Qualifiers 2 (was 0), hole stats from 8, 3 and 0 of them. A zeroed cache
  row of a total-only round cannot dilute putts, penalties or birdies (its id is
  never read).

## 2026-09-30 — A team with only 9-hole rounds this season is not a first run (D-71)

```text
PR/commit:      agent/clubhouse
Contract IDs:   none new (CH-4301, CH-4310 and CH-4319 change their words)
Data impact:    none
```

- **Issue.** With Holes at its default of 18, a team whose only rounds this
  season were 9-hole ones saw "No stats yet. Team and player stats fill in as
  players post rounds", which is false: the rounds exist, they are just not
  18-hole ones.
- **Fix.** D-71's first-run page is for no round of either length. A team with a
  9-hole round in the window gets CH-4301 with the CH-4319 hint ("choose 9 holes
  or Both in Filter") instead, desktop and phone. The same check
  (`nineRoundsInWindow`) drives the hint, so it never points at an empty page.
- **Also.** Game detail's make-rate curve, when the putt read fails, no longer
  sets the 15-20 ft band against the Tour's 15-25 ft value (P005).
- **Checked.** Tests for the nine-only team (desktop and phone), the no-round
  team (still the first run) and a 9-hole round from before the season (still
  the first run); the 15-20 ft mark; mutations of each caught.

## 2026-09-30 — Round filter with a Holes control: the same filter on every player and the team's figures (owner: "make it 9 or 18")

```text
PR/commit:      agent/clubhouse
Contract IDs:   none new (catalog CH-4101, CH-4313 to CH-4319; CH-4314 changes its words)
Data impact:    none (reads only; no migration)
```

- **Issue.** Team stats read only its three fixed windows and 18-hole rounds. A
  coach could not look at tournaments alone, a stretch of dates, a course or
  chosen rounds, or bring the team's 9-hole rounds in.
- **Fix.** The filter of the player profile (P005), applied to each player's own
  rounds ("Last 10" is each player's ten newest matching rounds) and to the
  team's figures pooled from them: the six cards and their changes, the trend,
  the leg cards, the grid, the putting rings and the phone's lists. Holes (18
  holes by default, 9 holes, Both): Scoring average, putts and birdies a round,
  Team SG per round, the weekly lines and each player's average and strokes
  gained are per 18 holes (a nine-hole round counts as half); greens, scrambling
  and the putting rings pool the holes; floors count whole rounds. Season bests
  stay the season's 18-hole rounds and say so while a filter is on (CH-4317). A
  grid row, a Season best and a phone row open the player with the filter kept;
  the CSV is named for the filter.
- **Also.** The grid's late-against-early change is per 18 and needs four whole
  rounds. With no 18-hole round but 9-hole ones in the window, the page says
  where they are (CH-4319).
- **Checked.** The data and screen tests of P005's entry (per-player cut, pooled
  figures, range before the season, the whole-round floors), mutations, axe and
  native-feel clean at 1280, 390 and 430px.

## 2026-09-30 — The Tour is the only benchmark (Q-88): no D1 anywhere

```text
PR/commit:      agent/clubhouse
Contract IDs:   none new (CH-4209's words change; its number doesn't)
Data impact:    none (reads the existing `pga_tour_value` column; no migration)
```

- **Issue.** Greens in regulation read "D1 averages 67%", the putting rings and
  their note graded the team against the D1 make rates, and `loadD1` also filled
  a women's team's gaps with the men's values. The owner's answer (Q-88): never
  a D1 benchmark, always the Tour.
- **Fix.** `loadTourBenchmarks` reads `golf_pga_standards.pga_tour_value` for
  the team's own tour only (the LPGA row for a women's team); a metric the tour
  has no value for has no benchmark, never the men's. The GIR card reads "Tour
  averages 66%", the rings' marks and the note grade against the Tour ("3 to 5
  feet is the only band below the Tour make rate"). The loader's field is
  `bench` and the read is logged as `tourBenchmarks`.
- **Checked.** strokes-gained.test (no Team stats screen, desktop or phone,
  renders D1, a division or college; the loader reads the Tour value of the
  team's tour and never falls back; the note in every branch); 11 mutations
  caught.

## 2026-09-30 — Strokes gained on Team stats: a headline, the window mean, bars that mean what they show

```text
PR/commit:      agent/clubhouse
Contract IDs:   none new (catalog CH-4311, CH-4312)
Data impact:    none (reads only; no migration)
```

### One baseline label

- **Issue.** Stored strokes gained is measured against the Tour (Broadie
  expected strokes; the women's curve is the men's scaled by 1.083), but each
  screen worded it its own way ("the women's baseline", nothing at all, and "vs
  D1" on Home and the phone profile).
- **Fix.** One helper, `lib/sg.ts` `sgBaseline(tour)`: "vs Tour" or "vs the
  women's Tour baseline" for a caption, "the Tour baseline" inside a sentence;
  an unknown tour claims none (CH-4210). The trend header, the leg note and the
  new headline use it.
- **Checked.** strokes-gained.test (57 cases); 2 mutations caught (men's label
  reading D1, women's reading Tour).

### Team SG per round, the headline (CH-4311, CH-4312)

- **Issue.** The page's first row had no strokes gained figure, though it is the
  number the owner reads first.
- **Fix.** A sixth card leads the row: the window's mean per round over its
  rounds with strokes gained, signed, green for a gain and amber for a loss,
  with its change against the previous 10 and "vs Tour · N rounds with shots"
  under it. No rounds with shots reads "—" and "Needs rounds with shots"
  (CH-4311); last 10 with nothing to compare reads "No earlier rounds", or "Too
  few earlier rounds with shots" when there are one or two (CH-4312). Season and
  Qualifiers have no previous window by design and claim nothing. The row is six
  columns (`--ch-fg-n`) and the loading skeleton draws six cards as tall as the
  loaded ones.
- **Checked.** strokes-gained.test; mutations caught: headline taken from the
  newest round, headline renamed, previous window ignored.

### The leg cards, the player list and the notes read the window, not the last week

- **Issue.** Each leg card's headline was the latest week's value, the SG-lens
  player list was sorted by (and showed) the last week, and the trend note said
  "The team has gained 1.0 a round from Aug 30 to Oct 12", a level where a
  change was meant.
- **Fix.** The card headline is the window's mean (`legTotals`); the list beside
  the trend shows and sorts by each player's window mean (`sgMean`, `scoreMean`,
  three rounds with strokes gained as in the grid), and says so in its caption;
  the note reads "The team's strokes gained are up about 1.0 a round since Aug
  30, a weekly average from −1.0 to 0.0" (flat under 0.15).
- **Checked.** strokes-gained.test; mutations caught: card headline back to the
  last week, sort back to the last week, list value back to the last week, note
  back to a level.

### Bars scaled to the data

- **Issue.** The phone's leg bars were clamped at 1.4 and the grid's tint at
  1.2, so against the Tour (approach about −2.7, putting about −1.9 for a
  college team) every big leg drew the same full bar.
- **Fix.** `sgScale` is the largest value shown, rounded up to a whole stroke,
  never under 1; bars are symmetric about zero and a bar's length is its value.
  The phone's Strokes gained by leg panel also draws the team total on the same
  scale. Colour stays gain green and loss amber.
- **Checked.** strokes-gained.test (a −2.6 leg is 43% of the track on a scale of
  3); mutations caught: a fixed 1.4 in the bars, a fixed 1.2 in the grid, no
  rounding up, a clamp in the share.

## 2026-09-30 — Page docs, permission proven, the export's names written as text

```text
Contract IDs:   13 new behaviour contracts: 40101, 40102, 40501, 40801, 40802, 40901, 41201, 41401, 41901,
                42001, 42101, 42301, 42401 (each named by a test title)
Actions:        5 (ACT-P004-*)
Data impact:    none
```

### Changed

- The six page docs, the manifest's actions, and CONTRACT.md answering all 25
  categories, with Permission (08) written from the route and the loader rather
  than assumed.
- The CSV export writes a player's name that starts with =, +, - or @ (or a tab
  or a return) as text. Players type their own names, and the export is opened
  in a spreadsheet (found while reading the export for the contract; Roster
  fixed the same thing as 30502).
- Tests: 12 added (the route's permission and address, the export's cells and
  its landing, the choices kept across a window change, the keyboard path, the
  loader's one pass and its logged reads, the busy state CH-4402) and five
  retitled to carry the IDs they prove; the meta test 42401 keeps the file
  honest. Each new test was mutation-checked.
- The catalog's CH-4402 and CH-4702 now name their tests (they said preview).

### Found and not fixed

- v2 draws Stats with no rounds ever as a whole-page empty (D-71). The loader
  reads only this season's rounds, so it cannot say "ever"; owner decision.
- The phone's scoring trend and the player profile's scoring trend draw nothing
  with fewer than two weeks or rounds, and say nothing (desktop says "The trend
  needs rounds in at least two weeks").
- `createFocusArea` (shared action): stores the coach id the browser sends and
  skips its roster check when the coach has no organisation or no team (see
  P005).
- The old address /golf/dashboard/stats/team is a Fairway page that redirects a
  non-coach with a conditional `redirect()`, the pattern that crashed /stats
  with React #310 (the note in stats/page.tsx). Players are not linked there.

### Verification

- `npx vitest run src/clubhouse/__tests__/stats-team.test.tsx` 42/42; `npm run
  -s typecheck:fast` exit 0; eslint exit 0 on the changed files. Not run in this
  pass: clubhouse:check, docs:check, build, a11y.

## 2026-09-30 — v2 phone built

- `StatsTeamPhone`, placed by the page frame so the window change and its
  notices are the desktop's: four figures, the scoring line with its mean,
  strokes gained by leg (new loader field `legTotals`), players sorted by Avg or
  SG (new grid field `avg`) opening their stats, and team putting. New catalog
  rows CH-4703 and CH-4805; the gaps against the board are Q-68. Seven tests,
  each mutation-checked.

## 2026-09-29 — Offline and slow window changes, a crash on the server render, the island split

- The window switch refuses to request anything offline (CH-4901) and says so
  once after 5 seconds (CH-4902). A section that crashes on the server render no
  longer fails the whole page: a Suspense inside each SectionBoundary (D-24).
  `StatsTeam` renders on the server and only the islands ship as client code
  (17.7 to 11.8 KB minified); the shell's animation features load lazily (D-25).
  One round-cache read serves the window, the previous window and the bests.
  CH-4209 and CH-4210: no benchmark of a guessed tour.

## 2026-09-29 — Fidelity pass and old address

- The prototype and the preview rendered box by box at 924 and 1280px against
  stats-team-01..05; the trend note margins, the players column, the leg cards'
  area fill, the putting rings and the grid subtitle were fixed. The old address
  /stats/team renders this page in place for a coach (D-23). D-26 keeps four
  copy choices as built.

## 2026-09-29 — Desktop build

- Team stats on the RLS-scoped client in one server pass, with trends and
  strokes gained first (the owner removed the team stat sheet), and the state
  catalog CH-40xx to CH-48xx.
