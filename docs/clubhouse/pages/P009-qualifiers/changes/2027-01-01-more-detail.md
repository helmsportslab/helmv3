# P009 — Changelog

## 2027-01-01 — More detail: the decision leads, on every screen

```text
Design package: none (owner, 2027-01-01: more brass, widgets and detail)
PR/commit:      branch claude/more-detail-qualifiers
Contract IDs:   none new
Controls:       CTL-P009-089 to 096 added
Actions:        none new
Data impact:    one read added for a coach (confirmed squads); no write, no
                database change
Held items:     none
```

Structure and charts stay. Every figure is read off the board the page already
holds (`brief.ts`, pure functions), and a card with nothing true to say is not
drawn.

### Added

- **The list leads with who holds the last spot.** Under the active qualifier:
  the last spot on a line of to par a round, rounds still to come and who owes
  them, the low round and the biggest climb. Each opens the page its figure
  comes from. Before the first score: days to go, the field and the seats.
- **The active card shows who is on score now**, a seat a player. Players level
  at the line are not given a seat: it says Tied. It goes once the squad is
  confirmed.
- **Rows say more.** A live row names its leader and how much is in; a finished
  one its winner, the margin and, for a coach, the confirmed squad.
- **Across the season:** a coach sees who keeps making the squad, a player
  their own finishes. Both need two to compare.
- **A qualifier:** the margin at the line (a player: their rounds against the
  field's average), and How each round played, with the leader or the viewer
  followed down the rounds.
- **Manage selections** opens on the squad as it stands, and every player's
  row has their rounds here and recent form. A pick settles into its seat.
- **Confirm and Close** draw the squad they are about.
- **New qualifier** draws the seats, the rounds to expect and how long it runs.

### Changed

- List rows share one set of columns on a desktop, and the facts beside the
  leaderboard are a line each.
- Brass marks what is being decided or was won: the last spot, a coach's seat,
  first place, a best finish, the active card's rim.
- The cards, icon seats, figures, bars and brass are the shared parts
  (`ui/Brass.tsx`, `ui/Tile.tsx`). One card a page wears the full frame: the
  active qualifier, the last spot, the coach's iPhone pace card, the squad.
- The chosen status filter is brass.
- **Fixed:** the coach's iPhone board's Low round and Improved read the rounds
  the standings count, so a second card for the same round no longer shows.
- **Fixed:** on a player's iPhone, with four or more rounds, the Thru dots ran
  over the to-par figures.

### What a player is never told

Whose low round a teammate's is, who owes rounds, and the squads of other
qualifiers. The loader asks for the squads only for a coach.

### What the figures count

Only rounds the board counts, in the place it counts them. A score a coach
entered for a round nobody posted keeps its figure and has no link, since there
is no card behind it. A confirmed squad keeps a player who has since left.
