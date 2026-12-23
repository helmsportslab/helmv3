<!-- markdownlint-disable MD013 -->
# Tournament from a qualifier: what step 12 needs

Status, 2026-12-21: item 1 (`create_tournament`) is built, in `src/lib/coachhelm/v3/chat/tasks/tournament-tasks.ts`, on the
general plan card; its own catalogue row, body and date range drawing are not. No flag: the Ask flags were removed on 19 Dec. The
finding below is settled: the link is round 1's `golf_events` id, and the "feeds" line now reads it that way. Items 2 to 7 are open.

Original status: plan, 2026-12-17. Nothing in this step is built. It needs a new server task, so it is not a styling pass, and a card
with no task behind it cannot ship (see "Why not client first"). The look is `prototype/tournament.html`, the copy is
`STATES.md` "Tournament from a qualifier", the beats are `TASKS.md` "Tournament from a qualifier" and `MOTION.md`. Own flag:
`clubhouse_coachhelm_tournament` (OPEN-DECISIONS 10), registered with the task that reads it, not before.

## Finding first: `target_tournament_id`

`golf_qualifiers.target_tournament_id` has a foreign key to `golf_events` (`src/lib/types/database.ts`,
`golf_qualifiers_target_tournament_id_fkey`; the demo seed writes a `golf_events` id too). `confirm_qualifier_selection` reads the
name for its "feeds" line from `golf_tournaments` instead (`src/lib/coachhelm/v3/chat/tasks/qualifier-flow-tasks.ts`, line 153,
`tourTable(ctx.sb, 'golf_tournaments').select('name').eq('id', q.target_tournament_id)`).
Whether the two ids are the same for a tournament made from the calendar is not shown by the code. If they are not, the line is
silently dropped (the result is `null`, there is no error). The only effect today is a missing fact line on that card. Settle it
(a staging query: does a `golf_qualifiers.target_tournament_id` exist in `golf_tournaments.id`?) before the new task links a qualifier
to the tournament it creates, because that link is what the line reads.

## Why not client first

`cards.test.tsx` ("has words and a body for every task tool the engine defines, and for nothing else") fails for a catalogue row with
no task in `create-tools.ts`, `tasks.ts` or `practice-draft.ts`. `create_event` cannot stand in: its input and its `cal` visual hold
one `date`, so a Friday to Sunday tournament, rounds, format, reply-by and a qualifier are not in the plan the card would draw.

## What to build, in order

1. **`create_tournament` task** (`create-tools.ts`, a `FlowDef`). Input from `createSchema` in
   `src/app/golf/actions/tournaments-calendar.ts` (`createTournamentFromCalendar`): name, rounds (date, start, course or label), `requiresRsvp`,
   `rsvpDeadline`, `attendeeIds`, `qualifierId`, `entries`. `plan` draws the card (three days on a week strip, "3 rounds · top 4 count",
   "By Fri, Jan 8", the names) and says "Nobody is told" until Confirm. `run` calls the action once with the flow's request id, and reports
   `invitesFailed` the way `eventFlow` does (the event saved, nobody told, one button re-sends the same invites).
   Extend the `cal` visual (or add `week`) with an `end_date` so `WeekDraft` can draw a range.
2. **`get_qualifiers`**: filter "most recent finished", return the cut line and a tie flag at the cut. Ask never breaks a tie.
3. **Board block** on the existing `qualifier_board` read figure (`studio`): the cut line, "5 picked of 8", tap a name to add or drop;
   the card's primary is disabled while a tie is open.
4. **Class check across a date range** before the event exists (a schedule read), for the class-clash branch. Ask never drops a player itself.
5. **`ask_user` card** (general button questions: segments, day and time chips, rows, a text field, Optional, Suggested) and **`create_trip`
   suggestions from past trips** plus the drafted itinerary note. Invite chips in the follow-up filter.
6. **The branches** with the exact copy in STATES: no qualifier yet (add with no players, nobody told), tie, class clash, invites failed
   (re-send), offline (Try again).
7. **Flag, preview fixtures, motion** (`MOTION.md` "Tournament from a qualifier": the land beat and 240 ms per player are the
   `--ch-ask-dur-land` token and one new `--ch-ask-dur-face` token).

Each of 1 to 6 is a server change with its own tests; 1 needs `npm run build` (a `'use server'` surface) and the pgTAP/RLS suite is not
involved (no schema change). No migration is needed for any of it: the plan to calendar link (`plan_id`) is separate and stays held.
