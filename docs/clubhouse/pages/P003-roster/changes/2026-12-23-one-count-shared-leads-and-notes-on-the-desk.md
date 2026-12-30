# P003 — Changelog

## 2026-12-23 — One count, shared leads, and the notes on the desk

```text
Design package: docs/clubhouse/pages/P003-roster/DESIGN.md
PR/commit:      agent/people-polish
Actions:        CTL-P003-068 (a recent round), CTL-P003-069 and CTL-P003-070 (Prep a one-on-one)
Data impact:    none; reads one more column (golf_players.is_test)
Held items:     the day on the coach's own note (its row is saved by CoachHelm's goals too, so it has no day of its own)
```

### Changed

- The desktop panel holds the coach's note and why an injured player is out, as
  the phone's profile does, with who can read each.
- Prep a one-on-one opens the player's CoachHelm page from the panel, from near
  the top of the phone's profile and from the player's Stats.
- Two players level on a leader card share it: T1 and both names.
- The leader cards on a computer are as tall as what they hold.
- The team card counts the players once and lists only the classes with somebody
  in them. "Not set" means no class year. A class sort puts past years near the
  end, and a player with no class year reads "Class not set" on both lists.
- A player's Roster shows its coaches even when the players didn't load, and
  says
  so when the coaches didn't.
- Strokes gained can sort the desktop table. The export's heads name the season,
  the rounds and that handicaps are self-reported.
- A recent round on a player's profile opens. Season stats that didn't load have
  Try again.
- The list's footnote says dots, which is what it draws. Copy invite link shows
  as loading while the link is made. A sheet with several requests has one main
  button, Approve all.
- Test accounts are on neither roster, as on Calendar and Home.
- A player's search and sort come back when they return.
- A player who joined this season and has no scoring round here reads "Joined
  Oct
  12, no scoring round here yet". A coach can't see rounds posted for another
  team, so the page no longer says the player hasn't posted one.
