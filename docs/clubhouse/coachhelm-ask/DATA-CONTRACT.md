<!-- markdownlint-disable MD013 -->
# Data contract

Checked against helmv3 `main` at 1ee29a14 (Dec 16, 2026). Engine: `src/lib/coachhelm/v3/chat/` (engine/protocol.ts, engine/turn.ts, tasks/, create-tools.ts, editable.ts, undo-hold.ts). Route: `src/app/api/coachhelm/v3/chat/stream/route.ts`. UI: `src/clubhouse/screens/coachhelm/chat/`.

Most of this design is a new face on events the backend already sends. The new work is listed at the end, marked NEW.

## Works today

### Asking

- **Thinking steps** come from `step_update` events. Each step has a kind (`read`, `find`, `compare`, `calculate`, `visual`, `draft`, `check`) and a subject (player, team, round, event, qualifier, tournament, plan, document). The step's mark and read chip map from these.
- **Words** come from `text_delta`. The reveal pace is client side (`reveal.ts`, `REVEAL_CLEAR`); the design's ≤ 40 words/s fits it.
- **Follow-ups** come from `suggestions` (engine/suggestions.ts). The design shows two.
- **Sources** come from the answer's evidence parts; "What I read" is `EvidencePanel.tsx`.
- **Stop**: for a coach, `DELETE` on the stream route ends the turn as `stopped` (`ChatTurnStatus`), keeps the words that had arrived, and undoes a card still counting down (`engine/running.ts`, since 2026-12-22). A browser that only goes away does not end a coach's turn: the answer is finished, stored, and picked up again with `GET` (`src/hooks/coachhelm/pick-up.ts`). Before that Stop ended only the browser's side: Vercel does not tell the function the request was aborted. A player's turn is not stored; it ends with its request. The design's freeze-and-morph is client only.

### Blocks

- The block kinds in the gallery map to today's studio and composition kinds (`studio/`, `visual/`, `cards/answers.tsx`). Choices is the brief block (`parts/BriefCard.tsx`). The plan is `draft_practice_plan`.
- "Not enough yet" and the measured vs. hypothesis note are existing honesty parts (`cards/truth.ts`); the design restyles them.

### Tasks

- **Proposal → decision**: tasks arrive as an ActionProposal; the coach's tap is a `decision` call. `awaiting_decision` is the turn status while a card waits.
- **Editing a card**: the editable fields come from the task's zod schema (`editable.ts`). `reviseInput` re-plans from the edit with every check and **no model call**. Date and time shapes are detected from the schema pattern, so the time sheet can be driven by the same fields.
  - `create_event` editable keys: title, event_type, date, start, end, location, notes, invite_player_ids, requires_rsvp.
- **Holding and Undo**: `UNDO_HOLD_MS` 8000 (`undo-hold.ts`, `held-runner.ts`). Nothing is written until the hold closes; Undo is a DELETE on the held receipt.
- **Approve all**: `approve_all` (`player-actions.ts`, `cards/ApproveAll.tsx`). The first failure stops the batch; the rest wait again.
- **Out of date**: `card_out_of_date` (tasks.ts and the task files) stops a save when what the card was drawn from changed.
- **Failure**: `create_event` already says "Nothing was saved." If invitations fail, it reports the event saved and names who wasn't invited.
- **Who hears**: for `create_event` only `requires_rsvp` tells anyone. A practice without replies is on the whole team's calendar and nobody is notified. The card says both because the backend does.
- **Calendar visual**: `create_event` sends a `cal` visual (day, start, end, title, where, who) and tells the app which day the event lands on.
- **Default length**: `USUAL_PRACTICE_MINUTES` 150 when the coach gives no end.
- **Moving a saved event**: `update_event` (tasks/event-edit-tasks.ts) keeps the length unless a new end is given, and tells nobody if the event doesn't ask for replies. Same 8 s hold. `cancel_event` is there too.
- **Publish a plan**: `publish_practice_plan` posts in Team chat.
- **Message the team**: `draft_message` hands the draft to Messages; Ask never sends.

### Errors

- `ChatErrorKind`: offline, lost, model, declined, truncated, budget, off, rate, signed_out, gone, card_retry, card_gone, consent. Each design error state maps to one: Lost connection → `lost`, Offline → `offline`, Too many questions → `budget` (or `rate`), Failed task → `card_retry`, Out of date → `card_gone`.

### History

- Search, rename and delete exist (`History.tsx`). Day breaks and jump to latest are client only.

### Tournament flow, today

- `get_qualifiers` lists qualifiers newest first; with an id it returns the board, the selected players and the tie rule. `confirm_qualifier_selection` blocks when there is a tie at the cut.
- `create_event` makes one-day events; type tournament is a plain `golf_events` row. Invites use `invite_player_ids` + `requires_rsvp`; replies land in `golf_event_attendance`.
- When invites fail after the event saves, the receipt already says the event "is on the calendar, but the invitations did not go out". The design keeps that meaning.
- `create_trip` takes every Plan a trip field (where, Bus / Van / Flight / Carpool, departs + time, from, returns + time, hotel, notes) and links `event_id`. With Announce it, "Trip: …" goes to the whole roster by push, in app and email, leaving out the confirmation number, flight, rooms and notes.
- A trip's travelers are its event's invitees, so the five invites are the travelers. Team Hub › Travel shows them and the event's days.
- Undo holds 8 s; cards in one batch share one Undo.

## New work

| | What | Where | Size |
| --- | --- | --- | --- |
| NEW | **Offline queue**: a question asked offline waits and sends when back ("Sends when you’re online"). | Client, Composer + Ask | M |
| NEW | **Since Monday digest** as three lines with a figure each, each line asking about itself. Today's `DigestCard` holds the content; the shape and the "ask about this" tap are new. | Client; the figure per line may need a field on the digest | S–M |
| NEW | **Link the plan to the event.** `create_event` has no `plan_id`, so the plan can only ride in notes. A `plan_id` would let Calendar open the plan and drives the plan warning. Needs a migration (held for Nick). | create-tools.ts + events table | M |
| NEW | **Use the plan's own times** (2 to 5 from the plan's blocks) instead of the coach's words or the 150 minute default. | create-tools.ts | S |
| NEW | **Week on the card.** The `cal` visual carries one day. Drawing the week needs that week's events in the visual; `get_schedule` already reads them. | create-tools.ts visual + card | S |
| NEW | **Clash check.** Nothing checks event overlaps today. The card and the time sheet need the day's other events and an overlap flag before Confirm. | create_event / update_event plan step | M |
| NEW | **Keep the length when the start moves** on the card (start and end are separate fields today). | Client, time sheet | S |
| NEW | **Plan warning** ("Plan runs 3 hours, 30 min past the end"). Needs the plan link. | Client, from plan_id | S |
| NEW | **Publish preview** of what one player sees. Needs the player-facing render of the plan post. | publish_practice_plan proposal | S |
| NEW | **Who was told** in done lines ("12 players told · push and email"). The receipt has the counts; the copy and channels need to be on it. | Receipt shape | S |
| NEW | **Search anywhere answers first** (desktop). The top-bar search and Ask share no path today. | Search + Ask route | M |
| NEW | **`create_tournament` task in Ask.** `createTournamentFromCalendar` already takes rounds, format, entries and a qualifier id; Ask has no task for it. Today a tournament from Ask is a one-day `golf_events` row of type tournament. | Ask tools + create-tools.ts | M |
| NEW | **"Most recent finished" qualifier.** `get_qualifiers` lists newest first but doesn't filter to finished; it also needs to return the cut line and a tie flag at the cut. | get_qualifiers | S |
| NEW | **Ask the coach with buttons, generally.** Today only `ask_practice_brief` shows button questions (up to 4 questions, 2 to 6 options). The trip needs a general `ask_user` card with segments, day and time chips, rows, a text field, Optional labels and a suggested pick. | New tool + card | M |
| NEW | **Suggestions from past trips** (last three by van, last hotel in Pinehurst, last From) and the **drafted itinerary note** from the tournament's rounds. | create_trip plan step | S |
| GAP | **Rooms, uniform, gear** (and flight, hotel address, phone, confirmation) are in the table, in Ask and on Team Hub, but not in Plan a trip or Edit trip. The card offers them; the sheet should too. | TripSheet | S |
| NEW | **Class check across a date range** before the event exists. | Schedule read | S |
| NEW | **Invite chips.** The follow-up filter drops chips that say "invite"; the tournament flow needs them. | suggestions filter | S |
| BUG? | `target_tournament_id` points at `golf_events`, but confirm looks it up in `golf_tournaments`. Check before building on qualifier selection. | confirm_qualifier_selection | — |
| — | Pinning and folders for chats | Not designed; not in scope | — |

Not checked: real Safari, a real iPhone, a real Mac.
