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

## Safety: report, block, coach remove, word filter (App Store 1.2, 2026-12-16)

- **Report**: hold someone else's message (phone) or open its menu (desktop) ›
  Report…: a reason, an optional note, Send. The server (`golf_report_message`)
  snapshots the text, so the report survives an edit or delete. The message is
  hidden for the reporter at once; the sheet then says "Thanks. We review
  reports within 24 hours." and offers to block the sender. Ops gets an email
  with the report id, reason and team only (never the text); the queue is
  `/admin/reports` (super admins: the snapshot and any attachment through a
  five-minute signed link; Remove message or Dismiss).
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
- **Report limit**: 20 reports per person per hour (each emails ops); the 21st
  gets a friendly refusal.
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
  out of storage, after the answer (`after-message-delete.ts`). A reported
  message keeps its files for `/admin/reports`. A failure is logged;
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

## Counts, the bell, pushes and reading (2026-12-23)

- **One count line** ("5 new in 2 chats", `clubhouse/lib/unread-line.ts`) for the
  rail, the menu and search, with a number on every unread row, muted ones too.
- **The bell's number** leaves chat messages out; its list still shows them, one
  row per chat ("Team chat, 14 new"), opening at the first unread. Older rows are
  counted and named by kind. A nightly job (`/api/cron/event-reminder-read`)
  marks a reminder read once its event has ended.
- **The app icon** carries unread messages plus the bell without them. Pushes
  send it once the push functions are redeployed; the iOS app sets it from a new
  build.
- **A chat opens at the first unread** with a New line, and is read again on
  return when the reader is at its end.
- **An announcement alert** opens that post in Team Hub, with Got it showing.

## People who left, and sending (2026-12-23)

- Someone no longer on the team gets no chat pushes. A chat of two with them is
  read only: the app refuses a send (`lib/golf/departed.ts`). The database does
  not refuse a direct insert yet.
- "Notify anyway" survives attaching a file; changing a new message's kind keeps
  the people still allowed; New message lists everyone and opens an existing
  chat.
- Photos and files page in hundreds and show the total.

## Shared references
- `docs/clubhouse/pages/P007-messages/`; `docs/clubhouse/messages-v2/`.

## Verification
`npm run test:file -- src/lib/golf`.

## Gaps and history
Older plans and audits stay where they are; link them here when they matter.
