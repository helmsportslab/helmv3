# P016 — Changelog

## 2026-12-23 — Smaller fixes: slips are caught, clears can be undone, and words say what happened

```text
Design package: none (root cause fixes, Dec 23 2026)
PR/commit:      #3171
Contract IDs:   CTL-P016-170 (new: More strokes, on the hole sheet); CTL-P016-011, 171, 172, 173 and 174 (new: Official results, Add event on the phone, Link rounds on Home, Link sure matches); CTL-P016-158 and 159 also answer an unusual total
Actions:        none new; Undo uses linkTournamentRound, enterTournamentScore and markTournament
Data impact:    none
Held items:     the finished-round database file (waits for its own approval)
```

### Changed

- **Hole by hole.** Any score up to 20 can be entered: More opens the higher
  ones. The sheet goes on from the hole the player started on, so a group off 10
  is not sent back to 1. A player is still "Thru 6" when one hole's par is
  missing.
- **Score sheet.** A total that looks like a slip (under 55 or over 130 on
  eighteen, under 28 or over 65 on nine) is asked about once, then saved.
- **Undo.** Clear score, Unlink round and Mark official each offer Undo for ten
  seconds. A score put back is never written over one saved since.
- **Live.** The field's "as of" time is in the team's time. Match play no longer
  shows a counting rule. A finished round says how many cards are missing.
- **History.** The line under the trend says better or worse against the rating,
  right for scores under it too. Dates carry the whole year. A season's label
  matches its dates.
- **Compare.** Gap to the drop is filled in. A drag that the phone cancels no
  longer leaves the chart stuck.
- **Who counted.** Only a score left out reads NC. A tie for the last counting
  score says so.
- **Edit event.** 8:00 PM in the East in summer stays a tee time. All day is
  read from the calendar entry.
- **Player's event.** It names every course, uses two columns on a desktop, and
  says when final scores could not load, with Try again.
- **Import results.** A file with one total for each player over several rounds
  is no longer saved as round 1: it asks which round the totals are for. Rows
  with no score, such as NC, are named instead of dropped quietly. One roster
  player can't be matched to two rows.
- **Link rounds.** One press links every sure match (same day, same course, only
  one round it can be), with Undo. A saved score is never replaced, and unclear
  rounds stay for the coach.
- **Official results.** Home, the event and the player's event link to the
  host's results page when the event has one. The desk's note that the host's
  number differs is gone, because the app never held those numbers.
- **Finding things.** The phone has Add event in the bar, and Home has a row for
  rounds waiting to be linked.
- **Player's past seasons.** A player can switch to earlier seasons under
  Played.
- **Speed.** Opening one event reads that event, not the whole team's history.
- **Words.** The button on New event reads Create event.
