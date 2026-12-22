# P013 — Changelog

## 2026-12-22 — What a rehearsal of Ask in a real browser found

```text
Design package: docs/clubhouse/coachhelm-chat-v3 and docs/clubhouse/coachhelm-ask (option A)
PR/commit:      agent/ask-maximize
Contract IDs:   CH-13050, CH-13921, CH-13952; new control CTL-P013-348 (Take a look)
Actions:        DELETE and GET on /api/coachhelm/v3/chat/stream; the undo action on a card
Data impact:    none in the schema. A stopped question's row carries a stop mark;
                a stopped answer is stored with the words it had
Held items:     no live model call yet; VoiceOver and a real iPhone not run
```

### Changed

**The player's Ask has the coach's look.** The dark green header becomes the
light one, with the greeting beside the mark, the focus as a row and three
questions about their own golf. On the live app a player who opens Ask on a
phone gets a menu button in dark grey on dark green, 1.19 to 1; here it is
16.37 to 1. The white golf ball goes with the old look; the mark is the wheel for
both. On 17 December only the coach's page was moved to option A, and `look`
could be left out without a word, so a player's stayed behind. `Ask` now
requires it. The switch above it (Board, Standing, Deep dive, Ask) is unchanged.

#### Stop, a dropped line and Back

- Stop ends the answer on the server. The words already there stay, also after
  a reload, under "Stopped before it finished." A card still counting down is
  taken back, with no error message.
- A coach who locks the phone, reloads or loses the line gets the finished
  answer, or "Getting the rest of your answer" while it is still being written.
- "Try again" works at once after Stop or a dropped line, and the question no
  longer stays behind in the message box.
- Back returns to the chat that was open, also one started in this visit.
- "Open in Ask" keeps the words already on screen and picks the answer up.
- After "Try again" a screen reader hears the new answer from its start.
- A player's Ask no longer puts a chat id in the address that leads nowhere.

#### The thread's movement

- The page follows a growing answer only for a coach who has gone to its end,
  and lets go the moment their hand moves it up. Since 11 November it could not
  be scrolled up while an answer was being written.
- A follow-up question on a phone lands at the top of the page.
- A card's countdown, its Undo, its outcome and its Edit form come into view
  clear of the message box.
- The Latest key stands on the message box, moves with it as it grows, and is
  there in quick chat too, where it was behind the box.

#### Cards

- The countdown says what the card does: "Cancelling in 8 seconds", not always
  "Adding". It turns into the outcome in one step, in the same place.
- Undo ends the wait at once.
- Two or more cards can be approved together under one Undo ("Approve both").
  The batch stops at the first card that fails and says which one, what was
  saved and what still waits.
- A failed card offers "Try again" only when that can work. When nobody can
  tell whether it was saved it says "Not sure this went through" and offers
  "Take a look". A card from before an update offers "Ask again".
- A drill name the bank already has is said before the card, not after Confirm.
- A card that sends nothing no longer says who can see it once it is undone or
  set aside. Set aside, it says what stays as it was.
- Cards stand in the order they were asked for. A decided card has no empty
  strip at its foot, and the ring's number goes as soon as Undo is pressed.
- "None after the window" is now a sentence: "Once closed, a poll cannot be
  reopened in the app."

#### Answers

- A worked-out stat counts the rounds Stats counts, also for a coach of two
  teams, and gets a drawing: by hole, by shot, by band, or yes and no.
- "From 150 yards and in" counts approaches. Chips from beside the green, drives
  and penalty rows were in it, which made players look far closer than they are.
  The Miss Compass had drives in it too. Chips count when the range asked for
  ends inside 50 yards; drives when the coach asks about the driver.
- "The last 10 rounds" of shots are each player's own newest ten that Stats
  counts, the rounds a worked-out stat uses. For the team they were the ten
  newest rounds of anyone, and when those were posted as totals only, Ask said
  there were no approach shots. Rounds without shots are now said.
- One rule for an approach shot. Stats, `get_shots` and `work_out_stat` each had
  their own: one player's shots from 175 yards out read 149 feet in Ask and 86 on
  Stats, in the same answer, and over all of production's shots from 125 to 175
  yards Ask's calculator read 34 feet where Stats reads 46. All three now call
  `readApproach`, over the same rounds, and `get_shots` has no reader of its own.
  A team read is the active roster's, and practice stays out, as on Team Stats.
- Greens hit by lie leave out par 3 tee shots, as Stats does.
- Ask can look at the shots. `work_out_stat` with `measure: list` gives the holes
  or shots behind a figure, 40 at most, in the order of a number when asked
  (`field`), so "which shot finished furthest" is one read. It used to see only
  totals. Two rounds on one day at one course carry their scores, so they no
  longer read as one round.
- The coach sees that list as one shot a line, the first eight. Any label with a
  sentence beside it is drawn so (`staysTable`): in a two-column table a phone
  squeezed the label to a word a line and cut the sentence off.
  How far the shot finished stands on the right in bold (`AskTable.lead`).
- Supporting text in Ask is the approved ink2 by day. An October rule of the old
  Ask ("Full contrast") outranked option A's, so every supporting line was
  near-black like the line it supports (owner: "no contrast"). Night was right.
- Ask writes a date with the month first ("July 2", "Thursday, November 12"), in
  its answers, its reads and its rules, as its cards already did. "2 July" read
  as a puzzle (owner: "The second of July?"). Home, the welcome and Messages still
  write "Tuesday 14 October"; that is a change of its own.
- A second review found the disagreement check could call two right figures a
  clash: a count from 100 yards and one from 150 share an id. It now compares only
  figures that ask the same thing. A list says which rounds it does not cover;
  `get_shots` counts the approaches that drew a penalty; a Stats band keeps the
  Stats edges beside any other band; "not in the window" is counted over the
  rounds asked about.
- When two reads of one figure disagree, Ask is told, with both samples, and its
  rules say to settle it before answering.
- `ask-stats-parity.test.ts` runs both sides for every player of a generated
  season and fails when they part.
- A round posted as a total is said to be one. Ask was not told, so it could not
  tell it from a round that failed to load.
- An average per hole keeps two decimals: +0.38 and +0.25 no longer read as 0.4
  and 0.3, "too close to call".
- An answer beside a chart says the one figure it turns on.
- A tournament round with no tee time given stays empty on the card, and the
  day after keeps its own time.
- A player's figures say that the team averages beside them leave that player
  out, which is why they differ a little from the team's own page.
- Players who tie share a place in the answer, its card and the calculation.
- A step that failed is not ticked, and a stopped answer says how many of its
  steps finished.
- Tables, quotes and numbered lists in an answer are drawn as such.
- The headline is coloured by its own sentence, not by the next one.
- Small charts stand level, the dashed line is explained once, and a line chart
  takes the full width on a phone.
- The line under a card gives the range of its samples, not only the largest.
- An answer's time is the same live and after a reload.
- A question typed on several lines keeps its lines.

#### The player's questions and sources

- Suggested questions make sense on their own, and the one just asked is not
  suggested again.
- Sources about the player's own golf no longer carry just their name.
- The dates in a reply card are not repeated under it.

**Message box.** One row is a capsule. A taller box has 20px corners and keeps
its keys at the foot.

### Why

The features were built against tests and previews. Using them in WebKit on
staging, with a stand-in for the model and with lines cut, answers stopped and
saves refused on purpose, showed what those could not.

### Verification

- Tests: `route.turns.test.ts`, `useCoachHelmChat.test.tsx`,
  `stopped-and-rejoining.test.tsx`, `left-chats.test.tsx`,
  `thread-cards.test.tsx`, `work-out-rounds.test.ts` and the suites beside them.
- WebKit on staging: every item above, as the demo coach and a demo player.
- Worked-out stats against separate SQL on staging: 56 of 56 figures agreed.
- The live version next to this branch, both real builds
  (`npm run clubhouse:live`): only Ask differs by design, plus the search field
  beside CoachHelm's switch and 4px on Home.
- 98 coach questions on the staging demo team, with Sonnet 5.6 answering as an
  agent in place of the API: speed, cost and the API's own checks are not proven.
  The 14 that showed a fault were asked again after the fixes, with no wrong
  figure. With the one rule, the shot list and the disagreement check in, 14 shot
  and hole questions were asked again, three of them new ones on approaches: no
  wrong figure. The disagreement note never fired, so only tests hold it.
- Not run: a live model call, VoiceOver, the Simulator, a real iPhone.
