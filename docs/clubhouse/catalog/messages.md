# Messages catalog (7xxx)

<!-- clubhouse:release-audit:start -->
## Catalog audit — 2026-10-06

Conversation rail, phone thread, growing composer, reply and group dialogs.
Check reader-position preservation, Return/newline versus desktop Enter,
keyboard height, long messages and draft retention.

See [current all-page evidence](../ALL_PAGE_AUDIT.md#p007-messages). Existing
checklist ticks and catalog identifiers retain their recorded scope. Automated
browser checks do not replace physical keyboard, gesture or
assistive-technology acceptance.
<!-- clubhouse:release-audit:end -->

Route `/golf/dashboard/messages` (coach and player) · code
`src/clubhouse/screens/messages/`, loader `src/clubhouse/data/messages.ts` ·
tests `src/clubhouse/__tests__/messages.test.tsx` · preview
`/clubhouse-preview/messages`
(`?state=empty|rail|failed|thread-failed|loading|loading-route|announcement|ann-failed|files-failed|add-failed`)
and `/clubhouse-preview/messages-player`. Below 820px the same numbers hold on
the phone design (`MessagesPhone`, `docs/clubhouse/phone/messages.md`); CH-7018
to CH-7021, 7214, 7215, 7306, 7307, 7409, 7410, 7604, 7704 and 7804 were added
with it.

Messages keeps the live realtime hooks (D-13). Every change runs through one
helper (`attempt` in `Messages.tsx`) with the same rules as `useAction`:
offline, nothing is sent (CH-1903); slow, it says so once (CH-1902); a failure
is reported and toasted with its number. The one exception offline is a plain
text: it waits in the thread ("Waiting for signal") and sends itself when the
signal returns (P007 70702, owner pick MSG-1, 3 Dec 2026), with no toast. A
plain message that fails stays in the thread with a red mark that opens Try
again and Delete message (CH-7016, 71403), and the draft is never lost.

## 70xx Error toasts

| # | When | They see | How | Test |
| --- | --- | --- | --- | --- |
| CH-7001 | A link opens a player (`?player=`) or a person (`?user=`, a player's Message coach) who isn't on the team | "Couldn't open that conversation" + "That player isn't on your team, or hasn't set up their account yet." ("That person…" for `?user=`) | `Messages` deep link | messages.test › CH-7001 |
| CH-7002 | Starting a direct thread fails | "Couldn't start the conversation" + "Try again in a moment." | `attempt('startDirect')` | messages.test › CH-7002 |
| CH-7003 | Creating a group fails | "Couldn't create the group". Done: "Group created · Pinehurst travel" | `attempt('createGroup')` | messages.test › CH-7003 |
| CH-7004 | Sending a message throws | "Couldn't send the message" + "It is in the thread, marked Not sent. Retry from there." The box stays empty: the bubble (CH-7016) is the one copy (owner 2026-10-01) | `api.send` | messages.test › CH-7004 |
| CH-7005 | The network drops mid-send (Safari's "Load failed", Chrome's "Failed to fetch", Firefox's "NetworkError…": the same test the bubble's CH-7017 uses, so the toast and the bubble agree; the browser's text is never shown) | "Couldn't confirm this message sent" + "It is in the thread: check it, then Retry from there if it did not arrive." | `api.send`, `isTransientNetworkErrorMessage` | messages.test › CH-7005; messages-audit.test › A-06 |
| CH-7006 | Sending attachments fails | "Couldn't send the attachment" + "Your message and files are still in the box. Try again." | `attempt('sendFiles')` | messages.test › CH-7006 |
| CH-7007 | Editing a message fails | "Couldn't edit the message" + "Your edit is still in the box." Done: "Message edited" | `attempt('edit')` | messages.test › CH-7007 |
| CH-7008 | Deleting a message fails | "Couldn't delete the message" + "It's back in the thread." Done: "Message deleted" | `attempt('remove')`, then refetch | messages.test › CH-7008 |
| CH-7009 | A reaction doesn't save | "Couldn't save the reaction" | `attempt('react')` | messages.test › CH-7009 |
| CH-7010 | Leaving a group fails | "Couldn't leave the group". Done: "You left the group" | `attempt('leave')` | messages.test › CH-7010 |
| CH-7011 | Muting or unmuting fails | "Couldn't mute the conversation" / "Couldn't turn notifications back on". Done: "Conversation muted" | `attempt('mute')` | messages.test › CH-7011 |
| CH-7012 | Acknowledging an announcement fails | "Couldn't send your acknowledgement". Done: "Acknowledged · coach can see you read it" | `attempt('acknowledge')` | messages.test › CH-7012 |
| CH-7013 | Marking an announcement task done fails | "Couldn't mark the task done". Done: "Task marked done" | `attempt('completeTask')` | messages.test › CH-7013 |
| CH-7014 | Posting an announcement fails | "Couldn't post the announcement" + "Your text is still here." Done: "Posted to Varsity · Bus times" | `attempt('createAnnouncement')` | messages.test › CH-7014 |
| CH-7015 | An open conversation disappears (left, or another team's) | "That conversation isn't available" + "You may have left it, or it belongs to another team." | `MessagesView` | messages.test › CH-7015 |
| CH-7016 | A message is refused | In the thread under the bubble, in the error red: "Not delivered"; a red mark beside the bubble opens Try again and Delete message (MSG-3) | `BubbleReceipt`, `SendState` (`m.failed`) | messages.test › CH-7016; send-state.test |
| CH-7017 | A message's send can't be confirmed | In the thread: "Couldn't confirm it sent"; the red mark opens Check the thread, Try again and Delete message (MSG-3) | `BubbleReceipt`, `SendState` | messages.test › CH-7017; send-state.test |
| CH-7018 | Adding someone to a group fails (the group's creator, desktop or phone Details › Add) | "Couldn't add Nora" + "Try again in a moment." Done: "Added Nora to Varsity team" | `attempt('addMember')` | messages.test › CH-7018 |
| CH-7019 | A coach's new group is created, but a coach picked for it couldn't be added (D-45) | "Group created, but Dan wasn't added" + "Add them from Details." (warning haptic) | `createGroup` | messages.test › CH-7019 |
| CH-7020 | Copying a message fails (phone, from the long-press sheet; desktop, from the message menu) | "Couldn't copy the message" + "Try again in a moment." Done: "Copied" | `PhoneThread`, `Bubble` menu | messages.test › CH-7020 |
| CH-7021 | A shared file won't open (Details › Files, or an announcement's Files) | "Couldn't open Room list · Pinehurst.pdf" + "Try again in a moment."; an announcement file with no stored copy: "That file has no stored copy to open." | `FilesPanel`, `FilesSection`, announcements `openDoc` | messages.test › CH-7021, wiring-p007-messages.test |
| CH-7022 | Text delivered, attachment metadata refused | "Message sent; attachments not saved". Only unsaved files and the original reply remain; retry sends no copy of delivered text | `sendFiles`, `Composer` | messages.test › CH-7022 |
| CH-7023 | Attachment send cannot be confirmed | Frozen original text/files/reply, "Couldn’t confirm this send", Retry send; reload restores stored filenames/request identity; queued later draft survives pending Retry and resumes after confirmation | `sendFiles`, `Composer` | messages.test › CH-7023 |
| CH-7024 | Removing someone from a group fails (the group's creator, desktop or phone Details › Remove) | "Couldn’t remove Eli" + the server's reason, or "They’re still in the group. Try again in a moment." The row comes back. Done: "Removed Eli from Varsity team" | `attempt('removeMember')` | wiring-p007-messages.test › a refusal puts the row back |
| CH-7025 | Deleting a conversation from your inbox fails | "Couldn’t delete the conversation" + "Try again in a moment." Done: "Conversation deleted" (it had shared mute's CH-7011) | `attempt('deleteConversation')` | messages.test › CH-7025 |
| CH-7026 | Marking a conversation read or unread from its row (menu or swipe) fails | "Couldn’t mark the conversation read" + "It still shows as unread. Try again.", or "Couldn’t mark the conversation unread" + "It still shows as read. Try again."; the row keeps its old state | `attempt('markRead')` / `attempt('markUnread')` in `use-inbox-api.ts` | messages.test › CH-7026 |
| CH-7027 | Closing a poll fails (the sender's Close poll, after the confirm) | "Couldn’t close the poll" + the server's reason. The confirm stays open and the poll stays open | `attempt('closePoll')`, `closeGolfPoll` | messages-polls.test › the sender closes it after a confirm |
| CH-7028 | Sending a poll fails (New poll › Send poll) | A refusal shows its reason under the form and keeps the draft; a send that throws also toasts "Couldn’t send the poll" + "Try again in a moment." A retry of the same draft reuses its id, so it can't post twice | `attempt('sendPoll')`, `sendGolfPoll` | messages-polls.test › a refused send keeps the draft |
| CH-7029 | A vote on a poll isn't saved (tap a choice in a poll card) | "Your vote wasn’t saved" + "Try again in a moment." The card goes back to the votes the server holds. Also a vote refused because the voter left the group (42501, RLS or the held vote guard) and a choice the poll does not offer (HINT `golf_poll_choice`) | `attempt('vote')`, `useMessageResponses.vote` (reasons `failed`, `member`) | use-message-responses.test › a refused vote goes back; messages.test › CH-7030 deleted, CH-7029 former member |
| CH-7030 | A vote is refused because the poll ended between the tap and the write (only with the held vote guard, OQ-68) | "Voting has ended" + "Your vote wasn’t counted. The result is final." ("This poll was deleted." when its sender deleted it meanwhile). The viewer's own row goes back to what the server holds | `attempt('vote')`, `useMessageResponses.vote` (reasons `closed`, `deleted`; HINT `golf_poll_closed`, `golf_poll_deleted`) | messages.test › CH-7030 |
| CH-7031 | An edited poll is sent after a send that threw, and the earlier copy had landed after all | "An earlier copy of this poll was already sent" + "Check the thread. Send this version too?", with Send this version (a new id) and Done (closes and clears the draft). Nothing is posted until the person chooses | `PollSheet`, `sendGolfPoll(priorClientId)` | messages-polls.test › CH-7031 |
| CH-7032 | Sending a report fails (Report message › Send) | "Couldn’t send the report" + the server's reason or "Try again."; the sheet stays open with the reason picked | `attempt` toast (`use-safety-api.ts`) | not yet (manual) |
| CH-7033 | Blocking or unblocking someone from Messages fails | "Couldn’t block Eli" / "Couldn’t unblock Eli" + the reason or "Try again." | `attempt` toast (`use-safety-api.ts`) | not yet (manual) |
| CH-7034 | A coach's Remove message fails (not a coach of the team, offline, or the server refuses) | "Couldn’t remove the message" + the reason; the message stays | `attempt` toast (`use-safety-api.ts`) | not yet (manual) |
| CH-7035 | A jump to a message (a search hit, a quoted reply) finds nothing: it was deleted, is hidden from this person, or didn’t load | “That message didn’t open” + “It was deleted, or it didn’t load. The conversation is at its newest message.” | `messageFocused(null)` (`use-inbox-api.ts`) | messages-thread-history.test › CH-7035 |
| CH-7036 | Someone signs out while messages or Practice scores they wrote have not sent, and a last try (up to 8 seconds) could not send them all | An alert dialog that counts them, “2 messages and 1 practice score haven’t sent”, and says what each choice does: Stay signed in (focused first; also Esc and the dim) or Sign out and lose them. Staying changes nothing: the pushes, the session and everything unsent stay. Outside the shell (coach approval, a wrong account at an invite) there is nobody to ask, so what is unsent stays under that person’s id | `chSignOut` (`lib/sign-out.ts`), `lib/unsent-work.ts`, `SignOutQuestion` (`shell/UnsentWork.tsx`) | sign-out.test; unsent-work.test › CH-7036 |
| CH-7037 | A message waits for signal and the signal returns while the person is on any page, not only Messages | Nothing on screen: it sends, with no toast (P007 70702). The open thread redraws it if Messages is up | `useSendWaiting` (`shell/UnsentWork.tsx`), `drainMessageOutbox` | unsent-work.test › CH-7037 |
| CH-7038 | Renaming a group fails (a coach's Rename group, Save) | "Couldn’t rename the group" + the reason. The sheet stays open with the name typed | `attempt('renameGroup')`, `renameGolfGroup` | messages.test › CH-7038 |
| CH-7039 | Handing a group to another coach fails (the maker's Hand over group) | "Couldn’t hand over the group" + the reason. The sheet stays open and the maker keeps the group | `attempt('handOverGroup')`, `handOverGolfGroup` | messages.test › CH-7039 |

## 71xx Validation

| # | When | They see | How | Test |
| --- | --- | --- | --- | --- |
| CH-7101 | A file of the wrong type or size | "Can't attach setup.exe" + the reason from the upload rules ("File type not supported…"); nothing is sent | `validateFile` | messages.test › CH-7101 |
| CH-7102 | An announcement with no title | "Give the announcement a title." | `NewMessage` | messages.test › CH-7102 |
| CH-7103 | An announcement with no body | "Write what the team needs to know." | `NewMessage` | messages.test › CH-7103 |
| CH-7104 | A group with no name | "Name the group so players know what it's for." | `NewMessage` | messages.test › CH-7104 |
| CH-7105 | Nobody chosen, or a coach's group with no player | "Choose who to message." / "Choose at least one person." / "Choose at least one player. Coaches join the group once it exists." (a coach group of coaches only) | `NewMessage` | messages.test › CH-7105, wiring-p007-messages.test |
| CH-7106 | More than ten files picked for one message (desktop or phone composer, phone New message) | Ten are kept, and a toast: "Up to 10 files per message" + "1 file wasn’t added. Send these, then attach the rest." (warning haptic) | `useAddAttachments` | messages.test › #6 CH-7106 |

## 72xx Didn't load

| # | When | They see | How | Test |
| --- | --- | --- | --- | --- |
| CH-7201 | Conversations don't load, or the read hasn’t answered in 15 seconds (GAP-S-11) | "Conversations didn’t load" + "Your messages are safe…" Try again | `Rail`, `useGolfConversations` (gives up after 15 s) | messages.test › CH-7201, use-golf-conversations.give-up |
| CH-7202 | A conversation's messages don't load | "This conversation didn’t load" + "Nothing was lost…" Try again; the composer is off (read-only box, "Replies are off until this loads", Send and Attach disabled, one line under it) | `Thread`, `Composer` | messages.test › CH-7202 |
| CH-7203 | Message search doesn't load | "Message search didn’t load" + "Conversations above still match by name." Try again | `MessageHits` | messages.test › CH-7203 |
| CH-7204 | Group members don't load | "Members didn’t load" Try again | `Details` | messages.test › CH-7204 |
| CH-7205 | The team list doesn't load (New message) | "Your team list didn’t load" Try again | `NewMessage` | messages.test › CH-7205 |
| CH-7206 | Announcements don't load, or the read hasn’t answered in 15 seconds (GAP-S-11) | "Announcements didn’t load" Try again; the conversations stay | `Announcements`, `useAnnouncementsRead` | messages.test › CH-7206, announcements-wait |
| CH-7207 | An announcement's replies, tasks and files don't load | "The details didn’t load" + "The announcement above is complete." Try again | `AnnouncementPane` | messages.test › CH-7207 |
| CH-7208 | The mute setting doesn't load | "The mute setting didn’t load" Try again | `Details` | messages.test › CH-7208 |
| CH-7209 | A message's attachments don't load | "Attachment didn’t load" + "Tap to try again" in place of the file tile | `Attachments` | messages.test › CH-7209 |
| CH-7210 | The conversation list crashes | "Your conversations couldn't be shown." + "The rest of the page is fine…" Try again | `SectionBoundary messages.rail` | messages.test › CH-7210 |
| CH-7211 | An announcement crashes | "This announcement couldn't be shown." … | `SectionBoundary messages.announcement` | messages.test › CH-7211 |
| CH-7212 | The thread crashes | "This conversation couldn't be shown." …; the rail stays | `SectionBoundary messages.thread` | messages.test › CH-7212 |
| CH-7213 | Details crash | "Details couldn't be shown." … | `SectionBoundary messages.details` | messages.test › CH-7213 |
| CH-7214 | The shared files don't load (Details) | "Files didn’t load" + "Your messages are safe…" Try again | `FilesPanel`, `FilesSection` | messages.test › CH-7214 |
| CH-7215 | The Add sheet's team list doesn't load | "The team list didn’t load" Try again | `AddMembersModal` | messages.test › CH-7215 |
| CH-7216 | A conversation's messages don't refresh while an earlier copy is shown | The messages stay; above them "This conversation may be out of date" + "It didn’t refresh…" Try again | `Thread`, `PhoneThread` | messages.test › CH-7216 |
| CH-7217 | Pending attachment recovery cannot be checked | "Couldn’t check a pending send" + "Try again before sending another message." Try again; ordinary Send stays locked | `Composer` | messages.test › CH-7217 |
| CH-7270 | A coach, in a 1:1 with a player who is in a class or an exam right now and whose pushes are held (P-10) | The composer's placeholder reads "Won't interrupt Theo in class" ("in an exam"); it promises only that the message will not interrupt now, nothing about when they read it. The field is still named "Message Theo". "Class at 1:00 PM" and a player whose pushes are not held leave the placeholder as it was | `Composer` (`sendNotify`) | class-awareness-messages.test › CH-7270 |
| CH-7271 | A message sent with Notify anyway, once a push really reached a device (P-10) | A quiet "Notified anyway" under the bubble. A 1:1 shows it to both sides, a group only to coaches (a teammate reading it would learn who was in class). Never shown on a failed send, and never merely because the coach asked: no confirmed push, no caption | `Msg` (`ch-ms-msg__na`) | messages.test › CH-7271 |
| CH-7272 | A coach, in a group of their own team with at least one player in a class or an exam (P-10) | A quiet row directly above the composer, "4 in class now" ("All 11 in class now"), hidden at 0, no names. It opens the In class now sheet scoped to the group: "4 of 11 in this group · Class names show to coaches only.", with a count ("7 here have no class status") in place of the No class status list | `GroupClassLine`, `InClassSheet` | class-awareness-messages.test › CH-7272 |
| CH-7273 | A coach opens Details on a 1:1 with a player of their team (P-10) | A Class status block: "In class until 11:50 AM · STAT 201", "Today: STAT 201 9:30 to 10:45 AM · …" and "From Theo’s class schedule · pushes held during class" (or "pushes not held"); "No class status" alone when the player is not tracked. Class names show here, never in the header | `ThreadClassSection` | class-awareness-messages.test › CH-7273 |
| CH-7218 | The Seen by list couldn't load (P-1) | "Couldn’t load who’s seen this" + "Try again in a moment." Retry; the receipt keeps the copy it held | `SeenByBody` | messages-seen-by.test › CH-7218 |
| CH-7219 | A team chat's last message doesn't load (the read of its newest message failed; the conversations did) | In the row, in place of the preview: "Last message didn’t load", in the preview's own quiet type, never "No messages yet". The chat stays in the list (a thread with no messages is otherwise left out unless a link opens it); the thread loads on its own when opened. A thread that truly has no messages still says "No messages yet". The read is logged (`fetch-team-chat-last-message`) | `ConvRowButton` (`lastFailed`), `hasNoMessages`, `useGolfConversations` (`last_message_failed`) | messages.test › CH-7219, inbox-model.test › CH-7219, use-golf-messages.team-chat-last-message.test |
| CH-7220 | A page of older messages doesn’t load as the reader scrolls up | Above the oldest message shown: "Older messages didn’t load" + "Everything below is still here." Try again. The messages already loaded stay, in place | `ThreadTop`, `useOlderMessages` | messages-thread-history.test › CH-7220 |
| CH-7221 | Earlier versions of an edited message don’t load ("Edited" pressed) | In the "Earlier versions" sheet: "Earlier versions didn’t load" + "Try again." with Try again | `EditedMark` | messages.test › CH-7221 |
| CH-7222 | A coach opens Details on a player and the player’s rounds don’t load | In the scoring card: "Ava’s rounds didn’t load" + "Try again." with Try again; the rest of Details stands | `PlayerForm`, `loadPlayerForm` | messages-widgets.test › CH-7222 |
| CH-7223 | Details' next events don’t load | In the Next card: "The calendar didn’t load" + "Try again." with Try again | `NextEvents`, `loadNextEvents` | messages-widgets.test › CH-7223 |

## 73xx Empty

| # | When | They see | How | Test |
| --- | --- | --- | --- | --- |
| CH-7301 | No conversations yet | "No conversations yet" + (coach) "Start one with a player, or create a team group."; the announcements section still draws under it on desktop, and the phone inbox draws the same compact line under its filter when announcements are listed or failed (GAP-S-01) | `Rail`, `PhoneInboxV2` | messages.test › CH-7301, first-run-ann-failed |
| CH-7302 | A rail search or a filter has nothing | Search: "No conversation names match" + Clear search (message hits may follow below); Groups: "No group conversations yet"; Unread: "Nothing unread" + "You’re caught up." + Show all | `Rail`, `PhoneInbox` (`RailEmpty`) | messages.test › CH-7302, #12 |
| CH-7303 | A conversation’s own search (Details › Search) finds no message | "No results" + "Try another name or word." The inbox search says it as CH-7302 does when no name matches either, and adds nothing when one does | `MessageHits` (`ConversationSearch`) | messages.test › CH-7303 |
| CH-7304 | A thread with no messages | One line, the same for a direct conversation and a group: "No messages with Jack yet" / "No messages in Qualifiers yet". No canned starters (#2958); on desktop the composer takes focus, on the phone it does not | `ThreadScroller` | messages.test › CH-7304, messages-player-session › an empty conversation |
| CH-7305 | Nothing open | "Start your first conversation" / "Pick a conversation" | `MessagesView` | messages.test › CH-7305 |
| CH-7306 | Nothing has been shared in the conversation (Details) | "No files shared yet." | `FilesPanel`, `FilesSection` | messages.test › CH-7306 |
| CH-7307 | Everyone on the team is already in the group (Add) | "Everyone on the team is already in this group." | `AddMembersModal` | messages.test › CH-7307 |
| CH-7308 | Signed in with no team (coach or player) | The page empty state: "You aren’t on a team yet" + "Messages open once you’re on a team roster, with your coaches and teammates." + Open team settings (a coach's Team, a player's Golf profile; the route passes the role) | `MessagesNoTeam`, from the route | messages.test › CH-7308 |
| CH-7309 | Nothing at all yet: no conversation and no announcement (D-71) | The shared page empty state (W19 B: the card with its tinted glyph tile): "No conversations yet" + "Message a player, a coach or the whole team. Everything stays inside {team}." (a player reads "Message a teammate or a coach.") + Start a conversation, and (coach) Message the team; the rail and thread empties (CH-7301, CH-7305) show only once something is listed. Only when both reads answered empty: a failed announcements read keeps the inbox, with "Announcements didn’t load" (CH-7206) and its Try again, never this page (GAP-S-01) | `MessagesFirstRun` (`isMessagesFirstRun`, desktop and phone) | messages.test › CH-7309, first-run-ann-failed |
| CH-7370 | Notify anyway is offered: a coach, a conversation of their own team, a recipient in class with pushes held (P-10) | Phone: a 450 ms hold on Send opens a menu with one item, "Notify anyway" + "In class until 11:50 AM · skips the class hold" (a group: "3 people here are in class · skips the class hold"). Desktop: a 24 px chevron beside Send opens "Send and notify anyway" with the same caption and the shortcut (Cmd Shift Enter, Ctrl Shift Enter elsewhere), and Cmd or Ctrl + Shift + Enter sends the same way; the hint under the field gains "· Cmd Shift Enter to notify anyway". A plain Send is unchanged. Offered with files attached too. Not offered when nothing is held | `SendCluster`, `sendNotify` | class-awareness-messages.test › CH-7370 |
| CH-7310 | Nobody has seen a group message yet (the Seen by list) | The sheet stays "Seen by"; one section, "Not seen yet", each row "Hasn’t opened this chat" | `SeenByBody` | messages-seen-by.test › CH-7310 |
| CH-7311 | A coach opens Details on a player with no finished round | In the scoring card: "No finished rounds yet. Scores show here after Ava’s first one."; no Stats link | `PlayerForm` | messages-widgets.test › CH-7311 |
| CH-7312 | Nothing is coming up for the person or team Details is about | In the Next card: "Nothing coming up on the calendar."; no Calendar link | `NextEvents` | messages-widgets.test › CH-7312 |

## 74xx Loading

| # | When | They see | How | Test |
| --- | --- | --- | --- | --- |
| CH-7401 | Messages is loading | Rail and thread as skeletons | `MessagesSkeleton` | messages.test › CH-7401 |
| CH-7402 | Conversations are loading | Five skeleton rows in the rail | `Rail` | messages.test › CH-7402 |
| CH-7403 | A thread is loading | Skeleton bubbles, both sides | `Thread` | messages.test › CH-7403 |
| CH-7404 | Message search is running | A skeleton result row | `MessageHits` | messages.test › CH-7404 |
| CH-7405 | Members are loading | Three skeleton rows | `Details` | messages.test › CH-7405 |
| CH-7406 | An announcement's details are loading | Skeletons where replies and tasks go | `AnnouncementPane` | messages.test › CH-7406 |
| CH-7407 | The mute setting is loading | A skeleton row | `Details` | messages.test › CH-7407 |
| CH-7408 | A message's attachments are loading | A skeleton file tile | `Attachments` | messages.test › CH-7408 |
| CH-7490 | The announcements read hasn’t answered while the conversations have (GAP-S-11) | The conversations draw at once; Announcements waits in its own section with a one-row skeleton (`aria-busy`). After 4 seconds its label adds "· Still loading…" (a status); after 15 seconds it becomes "Announcements didn’t load" (CH-7206) with Try again | `AnnouncementsWait` (announcements.tsx), `useAnnouncementsRead` | announcements-wait.test › CH-7490 |
| CH-7409 | The shared files are loading (Details) | A skeleton row | `FilesPanel`, `FilesSection` | messages.test › CH-7409 |
| CH-7410 | The Add sheet's list is loading | Three skeleton rows | `AddMembersModal` | messages.test › CH-7410 |
| CH-7411 | The Seen by list is loading | Three skeleton rows, `aria-busy`; the title reads "Seen by" alone | `SeenByBody` | messages-seen-by.test › CH-7411 |
| CH-7412 | A player’s scoring is loading (Details, coach) | The card with its title and three skeleton blocks, `aria-busy` | `PlayerForm` | messages-widgets.test › CH-7412 |
| CH-7413 | The next events are loading (Details) | The card with its title and two skeleton rows, `aria-busy` | `NextEvents` | messages-widgets.test › CH-7413 |

## 75xx Confirm

| # | When | They see | How | Test |
| --- | --- | --- | --- | --- |
| CH-7501 | Delete a message | "Delete this message?" + "It's removed for everyone in the conversation. This can't be undone." + the message quoted, clamped to three lines ("Attachment" for a file alone). Keep it / Delete message | `Modal` | messages.test › CH-7501, #14 |
| CH-7502 | Leave a group | "Leave Varsity team?" + "You stop getting its messages. Only the coach who made this group can add you back." | `Modal` | messages.test › CH-7502 |
| CH-7503 | Delete a conversation | "Delete 26-27 Group Chat?" + "It leaves your inbox. The other people keep their copy, and it comes back if someone sends a new message." Keep conversation / Delete conversation | `Modal` | messages.test › CH-7503, #19; hide-golf-conversation.test |
| CH-7504 | Remove a member (the group's creator, never their own row) | "Remove Eli from Varsity team?" + "Eli stops getting its messages. You can add them back from Add." Keep Eli / Remove (warning haptic) | `Modal` (`RemoveMemberModal`) | wiring-p007-messages.test › asks first |
| CH-7505 | A report was sent | "Thanks. We review reports within 24 hours." + "The message is hidden for you. You can also block Eli, so you stop seeing their messages." Block Eli / Done (Block Eli is left out when Eli is already blocked) | `ActionSheet` (`safety-sheets.tsx`) | not yet (manual) |
| CH-7506 | Report someone else's message (hold › Report…, or the desktop menu) | "Report message", the message quoted, "Why are you reporting it?" (six reasons), "Add a note (optional)" up to 500 characters, Send (off until a reason is picked); note: reports go to the Helm team, reviewed within 24 hours | `FormSheet` (`ReportSheet`) | not yet (manual) |
| CH-7507 | Block someone (hold › Block Eli, or from the report confirmation) | "Block Eli?" + "You won’t see Eli’s messages in any conversation, and Eli can’t start a new conversation with you. Eli isn’t told. Unblock anytime in Settings › Account." Block Eli / Cancel (warning haptic on success) | `ActionSheet` (`BlockSheet`) | not yet (manual) |
| CH-7508 | A coach removes someone's message (hold › Remove message) | "Remove this message?" + "It’s removed for everyone in the conversation. This can’t be undone." + the message quoted. Keep it / Remove message; it then shows as a deleted message | `Modal` (`RemoveMessageModal`) | not yet (manual) |

## 76xx Motion

| # | When | They see | How | Test |
| --- | --- | --- | --- | --- |
| CH-7601 | A message arrives or is sent | It appears in place, no count-up or stagger; the thread keeps its scroll unless you're at the bottom. Scrolled up, "N new messages" (or, with nothing new, "Jump to latest") takes you down; a thread opened with something unread marks its first unread message with a "New" divider that stays put | `Thread`, `PhoneThread` (`ThreadBelow`, `useNewDivider`) | messages.test › #17; thread-anchor.test; preview |
| CH-7602 | Someone is typing | Three dots pulse under the last message | `.ch-ms-typing` | preview |
| CH-7603 | Opening details or a reaction bar | It opens from its button (180ms); the reaction bar rises from the bubble's edge and leaves the same way. A fade alone with reduced motion | `CH_POP`; `Bubble` reaction bar (`AnimatePresence`, `chTween('quick')`) | preview |
| CH-7604 | A long press on a message (phone) | The message sheet rises (260ms), retaining selected text, whose it is and its actual timestamp ("Jonah · 2:05 PM", "You · …"): six reactions, Reply, Copy, and Edit and Delete on your own. Screens push and pop as the shell's CH-1610 | `PhoneThread`, `HoldLift` | messages.test › CH-7804 (the sheet and its actions); preview (the rise) |
| CH-7605 | Opening another conversation or announcement (desktop) | The new one settles in with a 6px rise (260ms) while the last fades out (180ms), hidden from assistive tech; each keeps its own scroll and a thread opens at its end. The first one a visit opens (the newest thread, or a link's) appears at once. Under Reduce Motion a 180 ms crossfade with nothing moving; instant with Animations off | `Swap` keyed on the pane's turn in `MessagesDesktop` | messages.test › CH-7605; preview (the timing) |
| CH-7606 | Changing the inbox filter on the phone (All, Unread, Groups) | The chosen chip takes the green fill and ink (a layer that fades in over the quick beat) while the last one lets go; the list under it settles in with a 6px rise (260ms) as the last fades out (180ms), hidden from assistive tech. Typing in Search filters in place. Under Reduce Motion a 180 ms crossfade with nothing moving; instant with Animations off | `.ch-msp-chip` transitions; `Swap` keyed on the filter in `PhoneInbox` | preview (the timing, WebKit 390) |
| CH-7607 | Muting a conversation from its row (owner decision 14) | The row's Mute… opens this sheet on that conversation, reading its mute as it opens; the same choices as the thread's Details | `RowMuteModal` in `MessagesView.tsx` | conv-context-menu.test › CH-7607 |
| CH-7608 | A group message's receipt changes ("Sent" → "Seen by 4 of 11" → "Seen by everyone") | The words cross-fade in place (180ms), the double check arrives on everyone; nothing on first paint, instant with reduced motion | `SeenByReceipt` | messages-seen-by.test › the receipt |
| CH-7609 | The Seen by sheet (phone) or popover (desktop) opens and updates live | Phone: a bottom sheet; desktop: a popover above the receipt (radius 16, opaque). Not yet first; a person who opens the chat moves to Seen | `SeenBySheet`, `SeenByPopover` | messages-seen-by.test › the list |
| CH-7610 | Pinning or unpinning a conversation on the phone (MO-18) | The tile rises 8 px into Pinned and fades in over 260 ms on the iOS curve in the same beat its row shrinks out of Recent; an unpin, or a pin the server refuses and reverts, shrinks the tile to .96 and fades it over 180 ms while the faces beside it close up. A first pin brings the Pinned card in as a row while Recent slides down; the last unpin's card leaves before Recent closes up. Haptics unchanged. Reduce Motion: the tile and the row fade over 180 ms and the gap closes at once; Animations off: at once | `PinTile` (a `PresenceRow`), `ListPresence` in `PhoneInboxV2` | pin-lift.test › MO-18 |

## 77xx Haptics

| # | When | They feel | How | Test |
| --- | --- | --- | --- | --- |
| CH-7701 | A change fails | The OS error pattern | `fail()` | messages.test › CH-7701 |
| CH-7702 | A change lands (edited, deleted, muted, group created; acknowledging uses the success pattern) | The OS success pattern (D-70) | `haptic('commit')` | preview |
| CH-7703 | Picking a reaction or a filter (opening a conversation or a search hit is a plain navigation tap and is silent, D-70) | A selection tick | `haptic('select')` | preview |
| CH-7704 | A long press on a message (phone) | A light tap as the sheet opens | `useLongPress` → `haptic('press')` | messages.test › CH-7704 |
| CH-7770 | The hold on Send reaches 450 ms (phone, Notify anyway offered) | A light tap as the menu opens; the click the hold ends in never sends | `useSendHold` → `haptic('press')` | class-awareness-messages.test › CH-7770 |

## 78xx Accessibility

| # | What | How | Test |
| --- | --- | --- | --- |
| CH-7801 | The composer is named for the conversation ("Message Varsity team"); a message that didn't send is an alert | `aria-label`, `role="alert"` | messages.test › CH-7801 |
| CH-7802 | Search results are announced as they arrive; desktop Enter sends and Shift+Enter adds a line; phone Return adds a line and Send sends. Desktop React: the reaction bar takes focus on its first reaction, ← → Home End move along it, Esc or a pick returns focus to React, Tab moves on | `aria-live`, key handlers | messages-audit.test › A-26; preview |
| CH-7803 | No axe violations in any preview state, 1280px and 390px | `npm run clubhouse:a11y` | a11y scan |
| CH-7804 | Phone: a message's actions have a path besides the long press (a "Message actions" button VoiceOver and keyboards reach, or a right click); each pushed screen is named by its title, and its back link names where it goes ("Back to Messages", "Back to Chat"). New message opens on its title; a hardware keyboard's Esc is Cancel, and focus returns to New message | `Bubble` `onActions`, `PhoneScreen`, `PhoneBar` | messages.test › CH-7804; messages-audit.test › A-28 |
| CH-7870 | Notify anyway without a long press (P-10) | Send keeps its name "Send" and is described by "Long press for more send options"; a visually hidden "More send options" button (44 px when focused) opens the same menu, so VoiceOver and keyboards reach it. The desktop chevron is named "More send options" | `SendCluster`; class-awareness-messages.test › CH-7870 |
| CH-7805 | The receipt's accessible name ("Seen by 9 of 11 people. Show who") sits on one stable node, its fading copies `aria-hidden`, so a count change isn't announced; the open list says moves politely ("Eli Brandt has seen it.") | `SeenByReceipt`, `SeenByBody` | messages-seen-by.test › CH-7805 |
