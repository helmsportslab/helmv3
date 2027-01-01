# 2027-01-01: more brass, widgets and detail

Nick, 1 January 2027: "I checked the screens. They need more brass. They need
more widgets and detail." The board's layout is unchanged: his pick for a new
one is still open. Every widget below reads what `loadTeamHub` already loaded.
No new query, write, flag or database change.

## New widgets

Code: `src/clubhouse/screens/hub/detail/`. Figures: `detail/model.ts`, pure and
tested.

| Widget | Where | Role | Source | Opens |
| --- | --- | --- | --- | --- |
| Scores against par, last 8 full rounds | Recent rounds tile and workspace | both | `rounds.rows` | the workspace |
| Average to par, under par, greens hit | Recent rounds | both | `rounds.rows` | none |
| Who has no scoring round in 14 days | Recent rounds tile (count) and workspace (names) | coach | `pulse` | none |
| Travelers with something open | Travel tile | coach | `ledger`, `travelerIds` | Travel |
| What to wear and pack | Travel tile | player on the trip | `uniform`, `gear` | Travel |
| Before you leave | Travel | coach | `ledger` for the travelers | each task, post or event |
| Things waiting on you | Travel | player on the trip | `queue.left` | To do |
| Next event's answer, and the two after it | This week tile | both | `rsvps`, `week.days` | This week |
| Who has not accepted, by name | This week | coach | `rsvps.rows[].notAccepted` | none |
| The trip a day falls in | This week | both | `week.days[].trip` | that trip in Travel |
| Players with something open | Tasks tile | coach | `ledger` | Tasks |
| Waiting on | Tasks | coach | `ledger` | each task, post or event |
| Progress this season | To do | player | `tasks.rows` | none |
| Also waiting on you | To do tile (count) and workspace | player | `rsvps`, `announcements` | Accept and Got it, in place |
| Still to sign | Announcements tile | coach | `notAcked` | Announcements |
| The next two files | Documents tile, desktop | both | `documents` | Documents |
| New this week, size | Documents | both | `at`, `size` | the file |

A list that did not load is left out or named. It is never shown as zero.

## Rules kept

- Replies are said only as who has not accepted, never as maybe or can't. An
  older Maybe or Can't counts as not accepted. `rsvpCounts` used to miss a
  Maybe;
  it is counted now, and `rsvps.rows[].notAccepted` holds the names.
- Nothing says who has read a post: that is not recorded.
- Late and waiting are brass. Red is for what failed.
- Practice rounds don't count in the 14 days, as on Home and Roster; the line
  says so, because the list beside it shows them.

## Moving between workspaces

`openItem` and `openTrip` open one workspace from another. The new one replaces
the old one's history entry, so Back and Close still return to the board. It
starts at its top with its title focused, and then the row named scrolls into
view.

## Controls

CTL-P010-131 to 135: a Waiting on row, one thing in it, Show all, a day's trip,
and a traveler's own open things.
