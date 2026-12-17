<!-- markdownlint-disable MD013 -->
# Data contract (against helmv3 @ 1ee29a14, Dec 16)

Everything except "last seen" comes from today's `loadQualifierDetail` (`src/clubhouse/data/qualifiers.ts:621`). No migration is needed for the board itself.

## Reads today

- `golf_qualifiers` (Q_COLUMNS): id, name, status, start_date, end_date, course_name, num_rounds, selection_slots_total, selection_slots_coach_pick, selection_state, team_id.
- `golf_qualifier_entries`: qualifier_id, player_id, status.
- `golf_rounds` (ROUND_SELECT): id, qualifier_id, player_id, qualifier_round_number, total_score, score_to_par, round_date, course_name, holes_played, status, created_at. Completed, non-test only.
- `golf_qualifier_score_corrections` for corrected scores.

## Part by part

| Part | Source |
| --- | --- |
| Entrants | count of entries |
| Rounds each | `num_rounds` |
| Spots, +pick | `selection_slots_total`, `selection_slots_coach_pick` |
| Rounds in / ring | completed rounds / entries × num_rounds |
| Dates · course | start_date, end_date, course_name |
| Zones, cut lines, gap | existing standings and `lineCrossing` (rank-slide.ts) |
| Round dots | rounds per player by `qualifier_round_number`; live = in-progress round from LiveOnCourse |
| Fold rows | each round's round_date, course_name, total_score, score_to_par |
| Total / Average / Pace | derived |
| Widgets, insights | derived from rounds and standings (pure functions, testable) |
| Live line "R3 −1 thru 12" | LiveOnCourse (holes_played, score_to_par) |
| Winner, Made the team | final standings + `selection_state` |
| Reopen | `writes.setStatus` → `updateQualifierStatus` ('in_progress') |
| Realtime | `useLiveStandings` (live.ts:128), unchanged |

## New: last seen per coach

The banner, "New" tags and the replay need to know when this coach last looked at this qualifier. Nothing stores that today (related: `users.last_seen`, `golf_conversation_read_marks`, `golf_player_notification_state`).

Proposed (Open decision 1): table `golf_qualifier_view_marks (user_id, qualifier_id, last_seen_at, primary key (user_id, qualifier_id))`, RLS to own rows, written when the coach leaves the board or after 3 s on it. Migration held until Nick says yes.

Replay: rounds with `created_at > last_seen_at` are "new". The old order is the standings computed without those rounds, so no history table is needed. Rounds edited after creation (corrections) count as new only if the correction is newer than last seen.

Fallback without the table: localStorage per device. Works, but a coach on two devices sees the banner twice.

## Not available

- No `submitted_at` or `completed_at` on rounds; use `created_at` (fold shows `round_date`, not submit time).
- No `closed_at` on qualifiers; the concluded header shows end_date, not the close date (Open decision 2).
- No notification when a round posts (Open decision 3).
