# P016 — Changelog

## 2026-12-23 — Scores read against the right thing, the right event first, and an event shows its trip

```text
Design package: none (root cause fixes, Dec 22 2026)
PR/commit:      branch agent/tournaments-majors
Contract IDs:   CTL-P016-164 (new: the event's trip row), CTL-P016-165 (new: Use the qualifier's team); CH-16384 and CH-16385 (new); CH-16253 also used on a player's list
Actions:        updateGolfTravelItinerary (from Edit event), createTournamentFromCalendar (now sent a trip)
Data impact:    none
Held items:     none
```

### Changed

- **Team score.** It is called complete only when the whole lineup is in. The
  event total and place show through the rounds that are in, and say so.
- **Who counted and the score table.** A typed score no longer reads "No score",
  and a substitute has a row.
- **Two courses.** Holes are read against the pars of the round's own course. A
  round's figure "vs rating" uses the tee it was set up with, and is left blank
  with no tee.
- **Places.** A rained out day no longer hides every place.
- **Compare.** The practice side covers the same dates as the tournament side,
  and "last season" with nothing on file shows nothing.
- **Import.** Two schools with similar names are no longer taken for one.
- **Next event.** A past event nobody closed no longer holds the top spot.
  Events to set up start with the soonest.
- **Live.** Scores that could not be refreshed say how old they are. A player's
  page refreshes too.
- **Times.** The lineup deadline is in the team's time. A first tee carries its
  start type and zone.
- **Players.** They see the role they had, and tournaments that are only on the
  calendar.
- **Individual events.** They no longer ask for a team lineup. The live page has
  one list of players, with no lineup card and no team line, and a player saved
  in an old lineup spot counts as entered on the event page too. The lock pop-up
  no longer promises a substitution.
- **Lineup from a qualifier.** When the qualifier that picks for the event is
  confirmed, the lineup page names its team and where each player would go, and
  one press adds them. It fills open spots only, moves nobody already placed,
  and saves nothing until the coach does. A qualifier still open, or reopened,
  offers nothing. Players who made it on score come in by the order they
  finished; if that order can't be read, the page says the team didn't load.
- **An old B team on an individual event.** With only B team players in, Publish
  is off and the page now says why.
- **B team on an individual event** is no longer offered. One an older save
  filled still shows, counts in the total, and can be emptied.
- **Lineup warnings on a phone** wrap instead of running off the edge.
- **History.** The rounds and players beside an average are the ones it
  averages: a round with no rated tee is not counted.
- **Edit event** is linked from the event page.
- **Trip.** The event page has one Travel row, for coach and player, that opens
  the trip in Team Hub. New event and Edit event can link one.

### Not in this change

- Swapping a player on an individual event once it is locked: the database moves
  team spots only, so it needs a database change.
- A player left off the lineup still hears nothing: handed to the lane that
  holds notifications.
- Rounds set up before this with no tee show no "vs rating" until a coach picks
  the tee in Edit event.
- Team Hub's own trip form can still set the link only when the trip is made.

### Verification

- See the PR body for each test and what was not run.
