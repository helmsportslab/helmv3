# P011 — Changelog

## 2026-12-23 — Rounds: figures say what they count, and names open rounds

```text
Design package: none (root causes RND-C19 (Rounds page part), C20, C24, C26, C28, C36, C37, C38, C39, EAR-C22, the Rounds part of EAR-C47)
PR/commit:      #3188 (agent/rounds-reading-majors)
Contract IDs:   CTL-P011-194 (a player on the live card), CTL-P011-195 (a practice day), CTL-P011-196 (a round in it), CTL-P011-198 (show all not sent in), CTL-P011-199 (make the event), CTL-P011-200 (not one event)
Actions:        createTournamentFromRounds (new): makes one tournament, enters its players and links their rounds
Data impact:    no database change; the new action writes only when a coach presses Make the event
Held items:     none
```

### Changed

- Season card: says how many of the season's rounds count ("8 of 11 rounds
  count"), the ribbon's line is named the season average, and the range beside
  Best runs over every counted round. A practice row says "Not in average", and
  setup and the finished round say so before it is posted.
- Course page: Rounds counts the same rounds the line above it does, with nines
  and practice named. Putts shows for one round, and for nines alone says it is
  over 9 holes.
- Round review: rounds played on one day go in the order they were played. A
  round that ties or beats the best says "Equals best here" or "Previous best".
  "Usually" reads the rounds that count; with fewer than five of those it reads
  all of them and says "practice included". "Where the strokes were lost" is
  now "Holes over par", which is what it lists.
- Score flow: the band's name has a row of its own above Out and In, so they no
  longer overlap when a round turns late. A phone leaves it to the note.
- Team rounds: the live card drops players not heard from, as Live does, and
  each name opens that player on Live. A qualifier has no team score, so it says
  "Low on the course"; a finished player may be lower.
  The page follows the card's own updates, so the card stays while players still
  report, however long the page has been open.
- Practice days: a day names how many courses it covered and which holes, and
  opens to its rounds. A day of one round is a link to it.

- Team rounds: a player who left keeps the rounds they posted for this team in
  the list, marked "Former player" (their name can't be read without a database
  change). They are not in the season figures, a month's average or on the
  player filter; with rounds grouped by player their own group keeps its
  average.
- Team rounds: "Not sent in" lists qualifier and tournament rounds started and
  not posted, who has them and how far they got. A failed read says so.
- Team rounds, Events: three or more players with tournament rounds at one
  course on the same or back to back days, linked to no event, are asked about
  once ("Was this a tournament?"). Make the event creates it, enters the players
  and links the rounds; if any step fails the event is taken away again.
  "Not one event" is remembered on that device only.
- Round review: the page opens before the CoachHelm debrief is read; the
  debrief streams in under it.

### Verification

- `course-page-shape`, `round-history-shape`, `stats-extra`, `rounds.test`,
  `round-tracking.test`, `score-flow-slider`, `review-ghost`,
  `team-rounds-live`, `team-rounds-events`, `team-rounds-unsent`,
  `team-rounds-former`, `team-rounds-group-caption`, `suggest-event`,
  `tournaments-suggest`, `round-debrief`, `menu-data`.
