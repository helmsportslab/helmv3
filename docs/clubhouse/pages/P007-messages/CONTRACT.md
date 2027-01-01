# P007 — Messages: page contract

<!-- clubhouse:release-audit:start -->
## Current contract audit — 2026-10-06

The manifest reports complete contract coverage and 18 mapped actions.
Existing Bridge IDs, catalog rows and generated contract tables remain
authoritative. Check reader-position preservation, Return/newline versus
desktop Enter, keyboard height, long messages and draft retention.

The [all-page audit](../../ALL_PAGE_AUDIT.md#p007-messages) distinguishes
implemented/tested behavior from open runtime acceptance; this pass does not
reserve new IDs or mark manual contracts verified.
<!-- clubhouse:release-audit:end -->

Every behaviour Messages promises, by the 25 V2 categories (D-69). A contract's
number is its Bridge ID (D-68: namespace 7, category, item); `Code` is the
catalog code on the element and in the test
(`docs/clubhouse/catalog/messages.md`).
Rows without a code are behaviours with no single element, recorded in
`config/clubhouse/bridge-contracts.json` by hand. The shell's contracts (P001,
namespace 1) apply here too and are named where they carry a category.
`clubhouse:check` holds this file to the registry.

## October 6 premium interaction corrections

Keyboard-only Message actions reveal visibly on focus without covering the
message. Quoted-message scrolling observes OS reduced motion and the live
Clubhouse Animations preference; disabled animation means an immediate jump.

## 01 — Default / core UI

Status: DEFINED

The page opens on the rail and, on desktop, the newest thread beside it without
marking it read (so an unread count never clears by itself). Deep links open or
start a thread, including one that arrives while the page is open (a bell
notification tapped here); a `?conversation=` thread missing from the list is
looked for once more before it opens. A search hit opens its thread and goes to
the matched message: scrolled to the middle (at once with reduced motion) and
ringed for a moment, with the end-anchor paused while it does (as Fairway's
search does). A player's inbox leads with one card for what waits on them, the
announcements still asking for an acknowledgement (70103, MSG-2), and a busy
group says how many of its messages are new (70104, MSG-9).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 70101 | — | `MESSAGES_READY` | Messages is open: the conversation rail, and on desktop the newest thread beside it, opened without marking it read; on the phone the inbox. |
| 70102 | — | `DEEP_LINK_OPENS_CONVERSATION` | A link with ?conversation=<id> opens that thread, and ?player=<golf_players.id> opens or starts the direct thread with that player; the address is then cleaned. A new link arriving while the page is open is taken too; a thread missing from the list is refetched once before it opens. A search hit opens its thread at the matched message, ringed for a moment; the end-anchor waits while it does. |
| 70103 | — | `WHAT_WAITS_ON_YOU_LEADS` | MSG-2 (owner pick A, 3 Dec 2026): a player’s inbox opens with one card for the announcements still asking for their acknowledgement: the newest one’s title and two lines, Acknowledge and Open, and how many wait when more than one. Acknowledging moves it to the next; with none left the card is gone. A coach never sees it; a search hides it. |
| 70104 | — | `A_BUSY_GROUP_SAYS_HOW_MANY_ARE_NEW` | MSG-9: a group or the team channel with more than one unread message leads its preview with how many are new ("4 new", 99+), unless it is muted or only marked unread. |

## 02 — Initial loading / skeleton

Status: DEFINED

Route skeleton (70201) in Messages' own shape, plus a skeleton for every section
that loads on its own. v2 timing: nothing for 150ms, then a fade (the shell's
11609).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 70201 | CH-7401 | `MESSAGES_IS_LOADING` | Messages is loading |
| 70202 | CH-7402 | `CONVERSATIONS_ARE_LOADING` | Conversations are loading |
| 70203 | CH-7403 | `A_THREAD_IS_LOADING` | A thread is loading |
| 70204 | CH-7404 | `MESSAGE_SEARCH_IS_RUNNING` | Message search is running |
| 70205 | CH-7405 | `MEMBERS_ARE_LOADING` | Members are loading |
| 70206 | CH-7406 | `AN_ANNOUNCEMENTS_DETAILS_ARE_LOADING` | An announcement's details are loading |
| 70207 | CH-7407 | `THE_MUTE_SETTING_IS_LOADING` | The mute setting is loading |
| 70208 | CH-7408 | `A_MESSAGES_ATTACHMENTS_ARE_LOADING` | A message's attachments are loading |
| 70209 | CH-7409 | `THE_SHARED_FILES_ARE_LOADING` | The shared files are loading (Details) |
| 70210 | CH-7410 | `THE_ADD_SHEETS_LIST_IS_LOADING` | The Add sheet's list is loading |
| 70211 | CH-7411 | `THE_SEEN_BY_LIST_IS_LOADING` | The Seen by list is loading |
| 70212 | CH-7412 | `A_PLAYERS_SCORING_IS_LOADING` | A player’s scoring is loading (Details, coach) |
| 70213 | CH-7413 | `THE_NEXT_EVENTS_ARE_LOADING` | The next events are loading (Details) |
| 70290 | CH-7490 | `THE_ANNOUNCEMENTS_READ_HASNT_ANSWERED_WHILE_THE` | The announcements read hasn’t answered while the conversations have (GAP-S-11) |

From the shell (P001): 10201 CH-1401, 10202 CH-1402.

## 03 — Background loading / refresh

Status: DEFINED

Realtime keeps the thread and the rail current without a reload (70301). There
is no pull to refresh; the list is realtime (D-43, Q-47).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 70301 | — | `REALTIME_UPDATES_ARRIVE` | New messages, edits, deletes and reactions arrive over realtime while the page is open, without a reload; the rail refreshes its last message and unread counts the same way. |

## 04 — Empty

Status: DEFINED

First-run (70401, no conversations) and filtered (70402 to 70404) are distinct,
and a failed read is never shown as empty. No team is the v2 page empty state
(70408). Open: v2 draws the no-conversations state as a whole-page empty (D-71);
the rail version stays until this page's v2 pass.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 70401 | CH-7301 | `NO_CONVERSATIONS_YET` | No conversations yet |
| 70402 | CH-7302 | `A_RAIL_SEARCH_OR_THE_UNREAD_FILTER` | A rail search or a filter has nothing |
| 70403 | CH-7303 | `NO_MESSAGE_MENTIONS_THE_SEARCH` | A conversation’s own search (Details › Search) finds no message |
| 70404 | CH-7304 | `A_THREAD_WITH_NO_MESSAGES` | A thread with no messages |
| 70405 | CH-7305 | `NOTHING_OPEN` | Nothing open |
| 70406 | CH-7306 | `NOTHING_HAS_BEEN_SHARED_IN_THE_CONVERSATION` | Nothing has been shared in the conversation (Details) |
| 70407 | CH-7307 | `EVERYONE_ON_THE_TEAM_IS_ALREADY_IN` | Everyone on the team is already in the group (Add) |
| 70408 | CH-7308 | `SIGNED_IN_WITH_NO_TEAM` | Signed in with no team (coach or player) |
| 70409 | CH-7309 | `NOTHING_AT_ALL_YET_NO_CONVERSATION_AND` | Nothing at all yet: no conversation and no announcement (D-71) |
| 70410 | CH-7310 | `NOBODY_HAS_SEEN_A_GROUP_MESSAGE_YET` | Nobody has seen a group message yet (the Seen by list) |
| 70411 | CH-7370 | `NOTIFY_ANYWAY_IS_OFFERED_A_COACH_A` | Notify anyway is offered: a coach, a conversation of their own team, a recipient in class with pushes held (P-10) |
| 70412 | CH-7311 | `A_COACH_OPENS_DETAILS_ON_A_PLAYER_2` | A coach opens Details on a player with no finished round |
| 70413 | CH-7312 | `NOTHING_IS_COMING_UP_FOR_THE_PERSON` | Nothing is coming up for the person or team Details is about |

## 05 — Validation

Status: DEFINED

Checked before anything is sent: attachments (70501), group name and members
(70502 to 70504), announcement fields (70505). A coach's group needs at least
one player (70505, CH-7105): it is a team broadcast, which given no players adds
the whole team. Message fields stop at 5,000 characters, the server's limit.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 70501 | CH-7101 | `A_FILE_OF_THE_WRONG_TYPE_OR` | A file of the wrong type or size |
| 70502 | CH-7102 | `AN_ANNOUNCEMENT_WITH_NO_TITLE` | An announcement with no title |
| 70503 | CH-7103 | `AN_ANNOUNCEMENT_WITH_NO_BODY` | An announcement with no body |
| 70504 | CH-7104 | `A_GROUP_WITH_NO_NAME` | A group with no name |
| 70505 | CH-7105 | `NOBODY_CHOSEN` | Nobody chosen, or a coach's group with no player |
| 70506 | CH-7106 | `MORE_THAN_TEN_FILES_PICKED_FOR_ONE` | More than ten files picked for one message (desktop or phone composer, phone New message) |

## 06 — Server / system error

Status: DEFINED

Every change has its own toast (70601 to 70616, 70636) naming what failed and
what to
do; every section that fails to load has its own notice with Try again (70617 to
70631). A team chat whose last message didn't load stays in the list and says
"Last message didn’t load" in its row, never "No messages yet" (CH-7219). A
crash stays in its section (SectionBoundary).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 70601 | CH-7002 | `STARTING_A_DIRECT_THREAD_FAILS` | Starting a direct thread fails |
| 70602 | CH-7003 | `CREATING_A_GROUP_FAILS` | Creating a group fails |
| 70603 | CH-7004 | `SENDING_A_MESSAGE_THROWS` | Sending a message throws |
| 70604 | CH-7006 | `SENDING_ATTACHMENTS_FAILS` | Sending attachments fails |
| 70605 | CH-7007 | `EDITING_A_MESSAGE_FAILS` | Editing a message fails |
| 70606 | CH-7008 | `DELETING_A_MESSAGE_FAILS` | Deleting a message fails |
| 70607 | CH-7009 | `A_REACTION_DOESNT_SAVE` | A reaction doesn't save |
| 70608 | CH-7010 | `LEAVING_A_GROUP_FAILS` | Leaving a group fails |
| 70609 | CH-7011 | `MUTING_OR_UNMUTING_FAILS` | Muting or unmuting fails |
| 70610 | CH-7012 | `ACKNOWLEDGING_AN_ANNOUNCEMENT_FAILS` | Acknowledging an announcement fails |
| 70611 | CH-7013 | `MARKING_AN_ANNOUNCEMENT_TASK_DONE_FAILS` | Marking an announcement task done fails |
| 70612 | CH-7014 | `POSTING_AN_ANNOUNCEMENT_FAILS` | Posting an announcement fails |
| 70613 | CH-7016 | `A_MESSAGE_IS_REFUSED` | A message is refused |
| 70614 | CH-7018 | `ADDING_SOMEONE_TO_A_GROUP_FAILS` | Adding someone to a group fails (the group's creator, desktop or phone Details › Add) |
| 70615 | CH-7020 | `COPYING_A_MESSAGE_FAILS` | Copying a message fails (phone, from the long-press sheet; desktop, from the message menu) |
| 70616 | CH-7021 | `A_SHARED_FILE_WONT_OPEN` | A shared file won't open (Details › Files, or an announcement's Files) |
| 70617 | CH-7201 | `CONVERSATIONS_DONT_LOAD` | Conversations don't load, or the read hasn’t answered in 15 seconds (GAP-S-11) |
| 70618 | CH-7202 | `A_CONVERSATIONS_MESSAGES_DONT_LOAD` | A conversation's messages don't load |
| 70619 | CH-7203 | `MESSAGE_SEARCH_DOESNT_LOAD` | Message search doesn't load |
| 70620 | CH-7204 | `GROUP_MEMBERS_DONT_LOAD` | Group members don't load |
| 70621 | CH-7205 | `THE_TEAM_LIST_DOESNT_LOAD` | The team list doesn't load (New message) |
| 70622 | CH-7206 | `ANNOUNCEMENTS_DONT_LOAD` | Announcements don't load, or the read hasn’t answered in 15 seconds (GAP-S-11) |
| 70623 | CH-7207 | `AN_ANNOUNCEMENTS_REPLIES_TASKS_AND_FILES_DONT` | An announcement's replies, tasks and files don't load |
| 70624 | CH-7208 | `THE_MUTE_SETTING_DOESNT_LOAD` | The mute setting doesn't load |
| 70625 | CH-7209 | `A_MESSAGES_ATTACHMENTS_DONT_LOAD` | A message's attachments don't load |
| 70626 | CH-7210 | `THE_CONVERSATION_LIST_CRASHES` | The conversation list crashes |
| 70627 | CH-7211 | `AN_ANNOUNCEMENT_CRASHES` | An announcement crashes |
| 70628 | CH-7212 | `THE_THREAD_CRASHES` | The thread crashes |
| 70629 | CH-7213 | `DETAILS_CRASH` | Details crash |
| 70630 | CH-7214 | `THE_SHARED_FILES_DONT_LOAD` | The shared files don't load (Details) |
| 70631 | CH-7215 | `THE_ADD_SHEETS_TEAM_LIST_DOESNT_LOAD` | The Add sheet's team list doesn't load |
| 70632 | CH-7216 | `A_CONVERSATIONS_MESSAGES_DONT_REFRESH_WHILE_AN` | A conversation's messages don't refresh while an earlier copy is shown |
| 70633 | CH-7022 | `TEXT_DELIVERED_ATTACHMENT_METADATA_REFUSED` | Text delivered, attachment metadata refused |
| 70634 | CH-7023 | `ATTACHMENT_SEND_CANNOT_BE_CONFIRMED` | Attachment send cannot be confirmed |
| 70635 | CH-7217 | `PENDING_ATTACHMENT_RECOVERY_CANNOT_BE_CHECKED` | Pending attachment recovery cannot be checked |
| 70636 | CH-7024 | `REMOVING_SOMEONE_FROM_A_GROUP_FAILS` | Removing someone from a group fails (the group's creator, desktop or phone Details › Remove) |
| 70637 | CH-7025 | `DELETING_A_CONVERSATION_FROM_YOUR_INBOX_FAILS` | Deleting a conversation from your inbox fails |
| 70638 | CH-7026 | `MARKING_A_CONVERSATION_READ_OR_UNREAD_FROM` | Marking a conversation read or unread from its row (menu or swipe) fails |
| 70639 | CH-7027 | `CLOSING_A_POLL_FAILS` | Closing a poll fails (the sender's Close poll, after the confirm) |
| 70640 | CH-7028 | `SENDING_A_POLL_FAILS` | Sending a poll fails (New poll › Send poll) |
| 70641 | CH-7030 | `A_VOTE_IS_REFUSED_BECAUSE_THE_POLL` | A vote is refused because the poll ended between the tap and the write (only with the held vote guard, OQ-68) |
| 70642 | CH-7029 | `A_VOTE_ON_A_POLL_ISNT_SAVED` | A vote on a poll isn't saved (tap a choice in a poll card) |
| 70643 | CH-7031 | `AN_EDITED_POLL_IS_SENT_AFTER_A` | An edited poll is sent after a send that threw, and the earlier copy had landed after all |
| 70644 | CH-7218 | `THE_SEEN_BY_LIST_COULDNT_LOAD` | The Seen by list couldn't load (P-1) |
| 70645 | CH-7270 | `A_COACH_IN_A_1_1_WITH` | A coach, in a 1:1 with a player who is in a class or an exam right now and whose pushes are held (P-10) |
| 70646 | CH-7271 | `A_MESSAGE_SENT_WITH_NOTIFY_ANYWAY_ONCE` | A message sent with Notify anyway, once a push really reached a device (P-10) |
| 70647 | CH-7272 | `A_COACH_IN_A_GROUP_OF_THEIR` | A coach, in a group of their own team with at least one player in a class or an exam (P-10) |
| 70648 | CH-7273 | `A_COACH_OPENS_DETAILS_ON_A_1` | A coach opens Details on a 1:1 with a player of their team (P-10) |
| 70649 | CH-7219 | `A_TEAM_CHATS_LAST_MESSAGE_DOESNT_LOAD` | A team chat's last message doesn't load (the read of its newest message failed; the conversations did) |
| 70650 | CH-7032 | `SENDING_A_REPORT_FAILS` | Sending a report fails (Report message › Send) |
| 70651 | CH-7033 | `BLOCKING_OR_UNBLOCKING_SOMEONE_FROM_MESSAGES_FAILS` | Blocking or unblocking someone from Messages fails |
| 70652 | CH-7034 | `A_COACHS_REMOVE_MESSAGE_FAILS` | A coach's Remove message fails (not a coach of the team, offline, or the server refuses) |
| 70653 | CH-7035 | `A_JUMP_TO_A_MESSAGE_FINDS_NOTHING` | A jump to a message (a search hit, a quoted reply) finds nothing: it was deleted, is hidden from this person, or didn’t load |
| 70654 | CH-7220 | `A_PAGE_OF_OLDER_MESSAGES_DOESNT_LOAD` | A page of older messages doesn’t load as the reader scrolls up |
| 70655 | CH-7036 | `SOMEONE_SIGNS_OUT_WHILE_MESSAGES_OR_PRACTICE` | Someone signs out while messages or Practice scores they wrote have not sent, and a last try (up to 8 seconds) could not send them all |
| 70656 | CH-7037 | `A_MESSAGE_WAITS_FOR_SIGNAL_AND_THE` | A message waits for signal and the signal returns while the person is on any page, not only Messages |
| 70657 | CH-7221 | `EARLIER_VERSIONS_OF_A_MESSAGE_DONT_LOAD` | Earlier versions of an edited message don’t load ("Edited" pressed) |
| 70658 | CH-7038 | `RENAMING_A_GROUP_FAILS` | Renaming a group fails (a coach's Rename group, Save) |
| 70659 | CH-7039 | `HANDING_A_GROUP_OVER_FAILS` | Handing a group to another coach fails (the maker's Hand over group) |
| 70660 | CH-7222 | `A_COACH_OPENS_DETAILS_ON_A_PLAYER` | A coach opens Details on a player and the player’s rounds don’t load |
| 70661 | CH-7223 | `DETAILS_NEXT_EVENTS_DONT_LOAD` | Details' next events don’t load |

## 07 — Network / offline

Status: DEFINED

A send whose confirmation is lost (70701) is told apart from a refusal. A text
written offline waits on the device and sends itself when the signal returns
(70702, owner pick MSG-1, 3 Dec 2026): the one exception to the shell's
"nothing is sent offline" (10703), which still holds for attachments, edits,
reactions and everything else on the page. Slow saves, the banner and Try again
while offline are the shell's (10702, 10701, 10704).

CH-1905.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 70701 | CH-7005 | `THE_NETWORK_DROPS_MID_SEND` | The network drops mid-send (Safari's "Load failed", Chrome's "Failed to fetch", Firefox's "NetworkError…": the same test the bubble's CH-7017 uses, so the toast and the bubble agree; the browser's text is never shown) |
| 70702 | — | `A_MESSAGE_WAITS_FOR_SIGNAL` | MSG-1 (owner pick, 3 Dec 2026; changes 10703 for message text): a text written with no signal waits on the device, drawn in the thread as "Waiting for signal · sends when you’re back", and sends itself when the signal returns, oldest first and before any new send, each under the id it was written with (so never twice). Kept per signed-in user and conversation in this device’s storage, so a reload keeps it; every sign-out empties it. A send that fails on the wire stays waiting (resending its id is safe: the server answers a duplicate as the success it is, before any push), nothing overtakes it, and the drain tries again after a backoff (2, 5, 15, 30 s) and on every reconnect; only a refusal is kept as Not delivered. Send now and Delete message from its menu. If storage refuses, it is Not delivered as before (CH-1903). Attachments, edits and reactions are still refused offline. |

From the shell (P001): 10701 CH-1901, 10702 CH-1902, 10703 CH-1903,
10704 CH-1905, 10705 CH-1909, 10706 CH-1910, 10707 CH-1912, 10708 CH-1913,
10709 CH-1915, 10710 CH-1914, 10711 CH-1916, 10790 CH-1990, 10791 CH-1991.

## 08 — Permission / authorization

Status: DEFINED

A link to a player who isn't on the team (70801), and an open conversation that
is no longer the viewer's (70802). Who may message whom is decided by the server
actions and RLS, never by this screen.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 70801 | CH-7001 | `A_LINK_OPENS_A_PLAYER_WHO_ISNT` | A link opens a player (`?player=`) or a person (`?user=`, a player's Message coach) who isn't on the team |
| 70802 | CH-7015 | `AN_OPEN_CONVERSATION_DISAPPEARS` | An open conversation disappears (left, or another team's) |

## 09 — Success

Status: DEFINED

A sent message takes its place without a toast (70901); every other change that
lands names itself in a toast (70902). The success haptic fires for both (D-70).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 70901 | — | `MESSAGE_SEND_LANDED` | A message sends: it takes its place in the thread with no toast, and the success haptic fires. |
| 70902 | — | `CHANGE_LANDED` | A change lands (edited, deleted, group created, member added, left, muted, acknowledged, task done, announcement posted): a toast names what landed, with the success haptic. |

## 10 — Warning

Status: DEFINED

A group created without one of the chosen coaches (71001): the group stands, and
the coach is told how to finish.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 71001 | CH-7019 | `A_COACHS_NEW_GROUP_IS_CREATED_BUT` | A coach's new group is created, but a coach picked for it couldn't be added (D-45) |

## 11 — Destructive

Status: DEFINED

Delete a message, Leave a group, Delete a conversation and Remove a member ask
first (71101, 71102, 71103, 71104) and fire the warning haptic. Remove a member
is the group's creator's, on anyone but themselves (`removeGolfGroupMember`, as
Fairway's group details allow); the creator still can't leave (D-47). Delete a
conversation (owner request,
2026-10-08, superseding D-48's "hidden") hides the thread from the person's own
inbox only: the others keep theirs, a new message brings it back, and a team
channel can't be deleted. It is offered only where the database has the
per-person hide (held migration 20261008160000).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 71101 | CH-7501 | `DELETE_A_MESSAGE` | Delete a message |
| 71102 | CH-7502 | `LEAVE_A_GROUP` | Leave a group |
| 71103 | CH-7503 | `DELETE_A_CONVERSATION` | Delete a conversation |
| 71104 | CH-7504 | `REMOVE_A_MEMBER` | Remove a member (the group's creator, never their own row) |
| 71105 | CH-7505 | `A_REPORT_WAS_SENT` | A report was sent |
| 71106 | CH-7506 | `REPORT_SOMEONE_ELSES_MESSAGE` | Report someone else's message (hold › Report…, or the desktop menu) |
| 71107 | CH-7507 | `BLOCK_SOMEONE` | Block someone (hold › Block Eli, or from the report confirmation) |
| 71108 | CH-7508 | `A_COACH_REMOVES_SOMEONES_MESSAGE` | A coach removes someone's message (hold › Remove message) |

## 12 — State preservation

Status: DEFINED

A refused text send stays in its failed bubble, with Retry and its original
quote target. A failed attachment send puts its text, files and original quote
target back in the composer (71201). An unsent draft is kept per conversation,
so switching threads and back finds it where it was (71202; fixed 2026-09-30,
it used to be lost).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 71201 | — | `DRAFT_KEPT_ON_FAILURE` | A send that fails puts the text and files back in the composer; nothing the person wrote is lost. |
| 71202 | — | `DRAFT_KEPT_ACROSS_THREADS` | An unsent draft is kept per conversation: switching to another thread and back finds it where it was; a send that lands clears it. |

## 13 — Optimistic UI

Status: DEFINED

Sends are optimistic and reconciled in place by id; a refused one stays marked
Not delivered (71301). One unconfirmed after a second says Sending…, and the
receipt then says Sent, never Delivered (71302, MSG-3 and MSG-5). A removed member's row leaves at once and comes back if the
server refuses (CH-7024). Reactions are not optimistic: picking one waits for
the write.
A click on a
reaction chip opens who reacted, and adding or taking back your own from that
card waits for the write too; a failure toasts (70607).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 71301 | — | `OPTIMISTIC_SEND` | A sent message appears at once under its final id and is reconciled in place when the server echoes it; a refused send stays in the thread marked Not delivered (CH-7016), never silently removed; one written offline waits for signal (70702). |
| 71302 | — | `SENDING_THEN_SENT` | MSG-3, MSG-5: a send still unconfirmed after a second says "Sending…" under it, faded in over the quick beat; once the server keeps it the receipt says "Sent" (never "Delivered": the app knows the server has it, not that a phone got it), then Seen. |

## 14 — Retry / recovery

Status: DEFINED

Try again on a refused message re-sends under the same id (71401), from the red
mark beside it (71403, MSG-3); Try again on a section re-reads only that section
(71402).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 71401 | — | `RETRY_FAILED_SEND` | Try again re-sends a refused message under the same id, so pressing it twice can never post twice; Delete message removes it from this device (71403). |
| 71402 | — | `TRY_AGAIN_SECTION_READ` | Try again on a section that did not load re-reads only that section (conversations, a thread, members, files, announcements) and keeps the rest of the page as it was. |
| 71403 | — | `A_FAILED_SEND_IS_FIXED_FROM_ITS_MARK` | MSG-3: a send that failed says so under the bubble in the error red ("Not delivered", or "Couldn’t confirm it sent") and carries a red mark beside it, a 44 px key; the mark or the bubble opens Try again and Delete message, with Check the thread first when the send is unconfirmed. No "Sending again" toast. |

## 15 — Data freshness / sync

Status: DEFINED

A send the client can't confirm says to check the thread before sending again
(71501), so nobody double-posts. A muted conversation is off the badge and its
unread dot is hollow (71502, MSG-6).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 71501 | CH-7017 | `A_MESSAGES_SEND_CANT_BE_CONFIRMED` | A message's send can't be confirmed |
| 71502 | — | `A_MUTED_CONVERSATION_IS_OFF_THE_BADGE` | MSG-6: a muted conversation (muted with no end, or one still ahead) stops feeding the Messages badge, by the fan-out’s own rule, and its row’s unread dot is hollow. When the mute runs out it counts again from last_read_at. |

## 16 — Micro animation

Status: DEFINED

Messages' own motion (71601 to 71606): a message appears in place, the typing
dots (never under a thread that didn't load), details and the reaction bar
opening from their buttons, the phone's message sheet, on desktop another
conversation or announcement settling in over the last (never the first one a
visit opens), and on the phone another inbox filter: the chosen chip's tint and
ink cross over the quick beat and the list settles in under it. A row's press is
a tint on the press beat, never a scale. The shell's: the page crossfade, the
press on keys, sheets and pushes (11601 to 11613, D-64); there is no first-paint
rise. Under Reduce Motion every swap is a 180 ms crossfade with nothing moving, and Animations off makes it
instant (MO-8, 3 Dec 2026). Pinning a conversation on the phone lifts its tile into Pinned in the same beat its row
leaves Recent, and an unpin lets the tile leave the same way (MO-18, CH-7610).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 71601 | CH-7601 | `A_MESSAGE_ARRIVES_OR_IS_SENT` | A message arrives or is sent |
| 71602 | CH-7602 | `SOMEONE_IS_TYPING` | Someone is typing |
| 71603 | CH-7603 | `OPENING_DETAILS_OR_A_REACTION_BAR` | Opening details or a reaction bar |
| 71604 | CH-7604 | `A_LONG_PRESS_ON_A_MESSAGE` | A long press on a message (phone) |
| 71605 | CH-7605 | `OPENING_ANOTHER_CONVERSATION_OR_ANNOUNCEMENT` | Opening another conversation or announcement (desktop) |
| 71606 | CH-7606 | `CHANGING_THE_INBOX_FILTER_ON_THE_PHONE` | Changing the inbox filter on the phone (All, Unread, Groups) |
| 71607 | CH-7607 | `MUTING_A_CONVERSATION_FROM_ITS_ROW` | Muting a conversation from its row (owner decision 14) |
| 71608 | CH-7608 | `A_GROUP_MESSAGES_RECEIPT_CHANGES` | A group message's receipt changes ("Sent" → "Seen by 4 of 11" → "Seen by everyone") |
| 71609 | CH-7609 | `THE_SEEN_BY_SHEET_OR_POPOVER_OPENS` | The Seen by sheet (phone) or popover (desktop) opens and updates live |
| 71610 | CH-7610 | `PINNING_OR_UNPINNING_A_CONVERSATION_ON_THE` | Pinning or unpinning a conversation on the phone (MO-18) |

From the shell (P001): 11601 CH-1601, 11602 CH-1602, 11603 CH-1603,
11604 CH-1604, 11605 CH-1605, 11606 CH-1606, 11607 CH-1607, 11608 CH-1608,
11609 CH-1609, 11610 CH-1610, 11611 CH-1611, 11612 CH-1612, 11613 CH-1613,
11614 CH-1614, 11615 CH-1615, 11616 CH-1616, 11617 CH-1617, 11618 CH-1618,
11619 CH-1619, 11620 CH-1620, 11621 CH-1621, 11622 CH-1622.

## 17 — Haptic

Status: DEFINED

Messages' own haptics (71701 to 71704) on the v2 grammar (D-70), with the
shell's (11701 to 11706).

CH-1704, 11705 CH-1705, 11706 CH-1706, 11707 CH-1707.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 71701 | CH-7701 | `A_CHANGE_FAILS` | A change fails |
| 71702 | CH-7702 | `A_CHANGE_LANDS` | A change lands (edited, deleted, muted, group created; acknowledging uses the success pattern) |
| 71703 | CH-7703 | `PICKING_A_REACTION_A_FILTER_OR_A` | Picking a reaction or a filter (opening a conversation or a search hit is a plain navigation tap and is silent, D-70) |
| 71704 | CH-7704 | `A_LONG_PRESS_ON_A_MESSAGE_2` | A long press on a message (phone) |
| 71705 | CH-7770 | `THE_HOLD_ON_SEND_REACHES_450_MS` | The hold on Send reaches 450 ms (phone, Notify anyway offered) |

From the shell (P001): 11701 CH-1701, 11702 CH-1702, 11703 CH-1703,
11704 CH-1704, 11705 CH-1705, 11706 CH-1706, 11707 CH-1707, 11708 CH-1708,
11709 CH-1709.

## 18 — Accessibility

Status: DEFINED

Messages' own (71801 to 71808): named rows and bubbles, the long press reachable
by keyboard and VoiceOver; a row reads who, how many unread and what was said
last (71807), and arrivals queue in the thread's log rather than overwrite
(71808, MSG-7). The shell's skip link, landmarks and dialog behaviour
(11801 to 11811). Axe runs at 1280 and 390 (`clubhouse:a11y`).

CH-1804, 11805 CH-1805, 11806 CH-1806, 11807 CH-1807, 11808 CH-1808, 11809
CH-1809, 11810 CH-1810, 11811 CH-1811, 11812 CH-1812, 11813 CH-1813, 11814
CH-1814.

CH-1804, 11805 CH-1805, 11806 CH-1806, 11807 CH-1807, 11808 CH-1808, 11809
CH-1809, 11810 CH-1810, 11811 CH-1811, 11812 CH-1812, 11813 CH-1813, 11814
CH-1814, 11815 CH-1815, 11816 CH-1820, 11817 CH-1821, 11818 CH-1822, 11819
CH-1830, 11820 CH-1831, 11821 CH-1832, 11822 CH-1840, 11823 CH-1841, 11824
CH-1842, 11825 CH-1816.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 71801 | CH-7801 | `THE_COMPOSER_IS_NAMED_FOR_THE_CONVERSATION` | The composer is named for the conversation ("Message Varsity team"); a message that didn't send is an alert |
| 71802 | CH-7802 | `SEARCH_RESULTS_ARE_ANNOUNCED_AS_THEY_ARRIVE` | Search results are announced as they arrive; desktop Enter sends and Shift+Enter adds a line; phone Return adds a line and Send sends. Desktop React: the reaction bar takes focus on its first reaction, ← → Home End move along it, Esc or a pick returns focus to React, Tab moves on |
| 71803 | CH-7803 | `NO_AXE_VIOLATIONS_IN_ANY_PREVIEW_STATE` | No axe violations in any preview state, 1280px and 390px |
| 71804 | CH-7804 | `PHONE_A_MESSAGES_ACTIONS_HAVE_A_PATH` | Phone: a message's actions have a path besides the long press (a "Message actions" button VoiceOver and keyboards reach, or a right click); each pushed screen is named by its title, and its back link names where it goes ("Back to Messages", "Back to Chat"). New message opens on its title; a hardware keyboard's Esc is Cancel, and focus returns to New message |
| 71805 | CH-7805 | `THE_RECEIPTS_ACCESSIBLE_NAME_ON_ONE_STABLE` | The receipt's accessible name ("Seen by 9 of 11 people. Show who") sits on one stable node, its fading copies `aria-hidden`, so a count change isn't announced; the open list says moves politely ("Eli Brandt has seen it.") |
| 71806 | CH-7870 | `NOTIFY_ANYWAY_WITHOUT_A_LONG_PRESS` | Notify anyway without a long press (P-10) |
| 71807 | — | `A_ROW_READS_WHO_HOW_MANY_AND_WHAT` | MSG-7: each inbox row is named in one breath: who, how many unread (or marked unread), how many new in a busy group, what was said last and by whom, when, and muted. |
| 71808 | — | `ARRIVALS_QUEUE` | MSG-7: messages that arrive while a thread is open are each a line appended to its polite log, so two within a second are both said, in order, never one over the other; a line leaves the log quietly a few seconds later (three at most). |

From the shell (P001): 11801 CH-1801, 11802 CH-1802, 11803 CH-1803,
11804 CH-1804, 11805 CH-1805, 11806 CH-1806, 11807 CH-1807, 11808 CH-1808,
11809 CH-1809, 11810 CH-1810, 11811 CH-1811, 11812 CH-1812, 11813 CH-1813,
11814 CH-1814, 11815 CH-1815, 11816 CH-1820, 11817 CH-1821, 11818 CH-1822,
11819 CH-1830, 11820 CH-1831, 11821 CH-1832, 11824 CH-1842, 11825 CH-1816,
11826 CH-1817, 11827 CH-1823, 11828 CH-1824.

## 19 — Responsive layout

Status: DEFINED

The phone stack at 820px and below (71901); the phone spec is
`docs/clubhouse/phone/messages.md` (approved).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 71901 | — | `PHONE_STACK` | At 820px and below Messages is the phone stack: Inbox, Thread, Details and New message push and pop as screens, never a shrunken desktop. |

## 20 — Keyboard / input

Status: DEFINED

Desktop Enter sends and Shift+Enter adds a line; phone Return adds a line and
Send sends. An IME keeps its Enter (72001). On the desk Option-Down opens the
next unread conversation and Option-Up returns (72002, MSG-8). The shell's edge swipe and browser
back pop a pushed screen (12001).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 72001 | — | `ENTER_TO_SEND` | In the composer Enter sends, Shift+Enter adds a line, and Enter while an IME is composing is left to the IME. |
| 72002 | — | `OPTION_DOWN_NEXT_UNREAD` | MSG-8: on the desk Option-Down opens the next unread conversation in the rail’s order (pinned first, muted ones skipped, wrapping once) and Option-Up returns to the one it left. In the composer, or any text field, the keys are always the field’s. Listed in the shortcuts sheet. |

From the shell (P001): 12001 CH-1906, 12002 CH-1907, 12003 CH-1908.

## 21 — Performance

Status: DEFINED

One fetch and one subscription per open thread; a one-pass loader (72101). Web
vitals are the shell's (12101).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 72101 | — | `ONE_LOAD_PER_THREAD` | Opening a thread fetches it and subscribes to it exactly once; the server loader reads the directory in one pass and never throws for a partial read. |

From the shell (P001): 12101 CH-1954.

## 22 — Analytics

Status: DEFINED

The shell records rage, dead and slow clicks for every page (12201 to 12203).
Messages adds no events of its own.

From the shell (P001): 12201 CH-1951, 12202 CH-1952, 12203 CH-1953.

## 23 — Logging / observability

Status: DEFINED

Failures reported, server reads logged, intents breadcrumbed (72301); the held
files action refuses when Clubhouse is off (72302).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 72301 | — | `FAILURES_REPORTED` | Every client failure is reported through chReport with surface messages.<action>; server reads log through chLogServer("messages", ...); each intent leaves a chTrail breadcrumb. |
| 72302 | — | `HELD_ACTION_REFUSES_OFF` | The held conversation-files action refuses before any read unless the Clubhouse UI is on for the caller (D-61). |

## 24 — CI / automated test

Status: DEFINED

Every catalog code is forced by a named test (72401); `clubhouse:check` fails a
catalog row of kinds 0 to 5 that no test names.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 72401 | — | `TESTS_NAME_CONTRACTS` | src/clubhouse/__tests__/messages.test.tsx names every catalog code it forces, and the conversation-files action has its own test file. |

## 25 — Helm Bridge action

Status: DEFINED

What the Bridge does with this page (owner decision D4, plan §6): it opens the
page as a dossier, reads the signals the page sends, and builds the page's
context pack for Claude Duet. The rows below are the Bridge's, not the page's,
so they never count as the page's own contract (B11 drift list 8).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 72501 | — | `OPEN_IN_BRIDGE` | The Bridge opens P007 Messages as a dossier (B02): its contract, states, controls, actions and docs, read from the graph this deploy shipped with. |
| 72502 | — | `SIGNAL_THE_BRIDGE_READS` | P007 Messages's signals (views, actions, outcomes, failures) reach the Bridge through POST /api/ch/signal and are read against the graph (plan §4). |
| 72503 | — | `CONTEXT_PACK` | The Duet desk (B13) builds P007 Messages's context pack: the contract, the code, what to read, how to reproduce and what done means (plan §9.1). |
