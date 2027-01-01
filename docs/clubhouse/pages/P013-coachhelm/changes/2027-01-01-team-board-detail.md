# 2027-01-01 · Team board: more detail, and brass with a job

Owner's words (1 Jan 2027): "They need more brass. They need more widgets and
detail", "I need more detail and intentionality on each screen".

Every figure below is one the board already loaded. No new read, action or
database change.

| What | Source | Opens | Control |
| --- | --- | --- | --- |
| The hole's answer: the part that costs the most, how many are behind Tour, who to start with | `stations`, `players.list[].legs` | that player (panel on a desk, file on a phone) | CTL-P013-440 |
| A spot's figures: behind Tour, weakest, strongest | `players.list[].legs` | | |
| Which way it's moving, by player | `themes` (the engine's own trend test) | that player | CTL-P013-441 |
| A read's drill under it | the read's `week` | the read, as before | |
| Cleared this week, and the way to the brief | `brief.cleared` | Monday brief | CTL-P013-442 |
| Goals under Working on | `brief.goals`, `brief.goalsNone` | that player | CTL-P013-443, 444 (all) |
| A Working on row opens | `brief.working`, proposed reads | the player; a proposed row its read; a focus several players share names them and opens nothing | CTL-P013-445, 446 |
| One mark a check in the record (up to 60) | `record.score` | Track record | CTL-P013-447 |
| A long spot lists four reads and two patterns first | reads and patterns here | the rest in place | CTL-P013-448, 449 |
| The player panel: four parts beside the team, first two reads, their work and goals | `players.list`, `stations`, `brief` | a read | CTL-P013-271 |

- Tour is the brass mark on every chart here. The brass is the shared one
  (`styles/brass.css`, `ui/Brass.tsx`): the hole has the lead card's frame, the
  chosen part the brass key, and the figures, the cleared tick and the target
  bars are the shared parts.
- On a desk the roster ends the left column and the record the right one, in the
  places they had; before, a tall spot left an empty half card beside it.
- The huddle gains figures on its axes, and a corner's words shorten before they
  cross Tour's line.
- A trend that didn't load is said, never shown as no change. Two players who
  share a first name are told apart.
- A read opened from the player panel starts at its own heading; closing goes
  back to where the coach was.
- The panel used to be a name and a link (7 Nov cut). It answers now; the file's
  own sections stay in the file.
