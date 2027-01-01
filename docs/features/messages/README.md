# Messages
Status: current. Behavior lives in the Clubhouse page docs linked below; this hub only routes. Owner: Nick.

## Purpose and roles
Team messaging between coaches and players: threads, replies, polls, read receipts.

## Observable behavior
Written down and approved in the Clubhouse page docs. Read these, not this file:

| Page | Behavior, design, wiring | Every state (errors, empty, loading, toasts) | Every button and action |
| --- | --- | --- | --- |
| P007 — Messages | [page docs](../../../docs/clubhouse/pages/P007-messages/PAGE.md) | [catalog](../../../docs/clubhouse/catalog/messages.md) | [manifest](../../../config/clubhouse/pages/P007-messages.json) (20 actions) |

## Implementation pointers
- UI: `src/clubhouse/screens/messages/`, route `src/clubhouse/routes/messages.tsx`.
- Logic: `src/lib/golf/message-*.ts`, `conversation-audience.ts`, `unread-message-count.ts`.

## What leads, and the detail beside a conversation (2027-01-01)

- A coach’s inbox leads with the announcement players still have to acknowledge,
  with their names; a player’s with the one
  waiting on them. A one-to-one whose last message is an unanswered question is
  tagged.
- Details beside a player shows a coach their scoring and next events; a player
  sees only their own next events. Both are
  browser reads under RLS, asked for when Details opens. Sources and links:
  WIRING.md, "Cards and links added 1 Jan 2027".

## Safety: report, block, coach remove, word filter (App Store 1.2, 2026-12-16)

- **Report**: hold someone else's message (phone) or open its menu (desktop) ›
  Report…: a reason, an optional note, Send. The server (`golf_report_message`)
  snapshots the text, so the report survives an edit or delete. The message is
  hidden for the reporter at once; the sheet then says "Thanks. We review
  reports within 24 hours." and offers to block the sender. Ops gets an email
  with the report id, reason and team only (never the text); the queue is
  `/admin/reports` (super admins: the snapshot and any attachment through a
  five-minute signed link; Remove message or Dismiss). Opening it leaves one
  `audit_log` row (who, when, which reports, never the text); if that can't be
  written, no message is shown. Held `20261223235000` also stops an admin
  reading other conversations directly.
- **Block**: from the same menu, after a confirm, and only for someone the
  blocker shares a conversation with (`golf_block_user`). The blocker stops
  seeing the blocked person's messages in every conversation (read path,
  realtime and search, `safety.ts › hiddenForViewer`) and their typing, stops
  getting push and email for them (`golf-message-fanout.ts`, fails open but
  logged), and neither can start a new one-to-one with the other
  (`createConversation` asks `golf_blocked_between` through the service role and
  fails closed once the table exists). The blocked person is not told and is not
  offered in New message. Existing group membership is not changed. Coach
  announcements are never hidden. Unblock in Settings › Account › Blocked people
  (names shown only for people the blocker still shares a conversation with).
- **Coach remove**: a coach of the team removes someone's message for everyone
  (`golf_moderate_delete_message`); it shows as a deleted message, its open
  reports close (also when it was already deleted), and `audit_log` records who
  removed what. A coach of another team who is in the conversation cannot. A
  removed message stays removed: the database refuses a client un-deleting or
  rewriting it (`golf_messages_removed_guard`), and Edit refuses it too.
- **Seen by**: a member whose reading starts after a message (`sees_from`, from
  `20261223050000_golf_message_seats.sql`, HELD) is in neither number of "Seen by
  4 of 11" and not in its list (`src/lib/golf/message-receipts.ts`).
- **Report limit**: 20 reports per person per hour (each emails ops); the 21st
  gets a friendly refusal.
- **Where a report can reach**: once `20261223050000_golf_message_seats.sql` and
  `20261223220000_golf_message_report_start.sql` are applied (both HELD), a person
  added to a conversation can only report messages from their start on, the same
  ones they can read.
- **Edits in the bell**: once `20261223036000_golf_message_bell_rows.sql`,
  `20261223050000_golf_message_seats.sql` and
  `20261223221000_golf_message_bell_start.sql` are applied (all HELD), an edit
  rewrites the alert of everyone who can read the message; someone whose start is
  after it keeps the words they had.
- **Word filter**: `src/lib/moderation/word-filter.ts` (server only) refuses
  slurs, explicit sexual terms and self-harm taunts on whole words in messages,
  edits, polls, group titles and announcements, after dropping accents and
  invisible format characters; ordinary swearing is not filtered. Direct
  PostgREST inserts skip it (follow-up).
- Until `20261216120000_golf_ugc_reports_blocks.sql` is applied, none of
  Report/Block/Remove is offered and the filter still runs.

## Who can read what in a group, and what deleting takes (2026-12-22)

- **New members** read from the moment they join (`sees_from` on the seat, set by
  the database). In Add, the coach can share the last 25 messages instead. Until
  `20261223050000_golf_message_seats.sql` is applied a new member reads
  everything and the choice isn't offered (`mayShareLast`).
- **The Team Channel follows the roster**: nobody is removed from it by hand, in
  the app or in the database.
- **Deleting a message** (its sender, or a coach's Remove) also takes its files
  out of storage, after the answer (`after-message-delete.ts`). The database says
  which files may go (`golf_deleted_message_files`): only the sender's own
  upload, in that message's own folder, that no other message names. Until
  `20261223223000_golf_deleted_message_files.sql` is applied, no file is removed.
  A reported message keeps its files for `/admin/reports`. A failure is logged;
  `scripts/repair/remove-deleted-message-files.ts` takes what was left, dry run
  unless `--confirm`.

## What has not sent, and signing out (2026-12-22)

One rule for messages and kept Practice scores (`src/clubhouse/lib/unsent-work.ts`): what a person wrote is theirs.

- **A waiting message sends from any page** (`shell/UnsentWork.tsx`), not only
  while Messages is open.
- **A sign-out they choose** sends what waits first, for up to 8 seconds, then
  asks about the rest (CH-7036). Signing out anyway clears it, with every draft
  they typed. The theme, clock, units and the sign-in email stay.
- **A session that runs out** clears cached rows and deletes nothing unsent. It
  stays under that person's id, is read and sent for nobody else, and sends when
  they sign in again.
- Offline rounds have their own queue and are not part of this.

## While the block list is unknown (2026-12-22)

Other people's words stay covered in the thread, and the inbox line reads
"Message not shown yet" until the block list loads. Search waits for it too.

## Edits, groups, marks and suspensions (2026-12-23)

Each needs a held migration (`supabase/migrations/HELD.md`, 20261223090000 to
090700). Until it is applied the app says so, offers nothing, or keeps the old
behaviour.

- **Edit** for 15 minutes; earlier text is kept and shown from "Edited".
- **Rules**: no blank text, 5,000 letters at most, the server sets the sent time,
  and only a group can be left.
- **Mark as unread** is saved on the account and counts 1.
- **Groups**: any coach in one renames it; its maker hands it to another coach.
  Someone who left the team and is back can be added back by the maker.
- **Who reads a group's row**: its members; the whole team reads only the Team
  Channel's.
- **Suspend**: `/admin/reports` suspends the sender of a reported message and
  lifts it again. The sign-in ban covers every Helm app on that account.

## Shared references
- `docs/clubhouse/pages/P007-messages/`; `docs/clubhouse/messages-v2/`.

## Verification
`npm run test:file -- src/lib/golf`.

## Gaps and history
Older plans and audits stay where they are; link them here when they matter.
