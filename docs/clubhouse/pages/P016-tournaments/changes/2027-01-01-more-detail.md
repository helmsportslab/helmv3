# P016 — Changelog

## 2027-01-01 — More detail, and brass with a job

Each page now answers a question with figures the app already holds. No new
table. Two reads grew: a tee's own hole yardages, and a player's own earlier
rounds on the course of an event to come.

- **Events (coach).** Scoring against par with each event a bar, who carries
  the team, us against the field, our finishes, and the days until the next
  event.
- **Event, before play.** Days to go, the lock and the first group lead. Then
  the lineup by slot with open spots, the course hole by hole with its hardest
  hole, and each day's first group.
- **Event, played or live.** Where we stand and the gap to each team, each
  team round against par, and how the holes played.
- **Live.** The team line with the field, the holes left and the last score to
  count; each player's holes as a strip.
- **History.** Seasons side by side, and the teams we meet with our record.
  B teams and other divisions are left out.
- **Lineup.** This lineup's recent scoring and how often each player counted.
- **Review.** The event's facts stand in when there is no evidence to show.
- **Link results.** Each match shows its strength as one to three notches.
- **Player.** My scoring by event, and one event's own rounds against par. An
  event to come shows the days to go, the course, and their past rounds there.
  A live event leads with their own card, hole by hole.
- Score colors are one set everywhere: green under par, pale green for par,
  gray for a bogey, amber for a double or worse.
- Brass marks one thing a card: the best or newest result, our place, the
  hardest hole, an open spot, or the chosen side.
- Cards whose figures aren't known are left out, never drawn with dashes.
- Loading pages follow the new layouts.
- The brass is the shared kit: every card's icon sits in the brass seat, the
  card a page is opened for has the double frame, and lead figures, chart marks
  and empty pages use the shared parts.
- **Compare.** Leads with the answer: who scores better to par and by how much,
  or Level when the gap is inside the noise, then the biggest other gap, which
  opens its group in the table.
- **Review, one round.** Each player's score against par stands beside the
  facts. With no finished team round, the notes stand there instead.
- **A tie for the last counting score** adds nothing to a player's tally on
  Events, the event page, the lineup and the counting rate alike. One rule,
  `roundCounted` in `scoring.ts`.
- **Counting rate in Compare.** Always counting against never counting reads as
  a gap. It read as Level, because nine of nine has no spread of its own.
- **Nothing to compare or review.** Compare offers only questions with rounds on
  both sides. A finished event with no scores says so, with no empty card.
