# P010 — Team Hub: wiring map

> 2026-12-23 (RD-003, PR 2): the tab well and Home are gone. Team Hub is a
> board of six tiles that each open a workspace. Where this page says "tab",
> read "workspace" (opened from its tile; `?tab=` still names it); Home, Waiting
> on, Your queue, Updates and the latest post card no longer exist. See
> [changes/2026-12-23-rd-003-pr2-tile-board.md](changes/2026-12-23-rd-003-pr2-tile-board.md)
> and [team-hub/MOTION.md](../../team-hub/MOTION.md) section 8.
>
> 2027-01-01: the widgets added to each tile and workspace, with the data each
> reads and where it opens, are in
> [changes/2027-01-01-more-detail.md](changes/2027-01-01-more-detail.md).

<!-- clubhouse:release-audit:start -->
## Current ownership audit — 2026-10-06

Root: `src/clubhouse/screens/hub`. The AST inventory found 7 source files, 14
overlay/control sites and 0 motion nodes. Hub tabs, compose, assignment, trip,
document and confirmation sheets.

Exact call sites, direct package imports, responsive styles and mapped tests
are in the [all-page audit](../../ALL_PAGE_AUDIT.md#p010-hub). Shared
Modal/Menu/PhoneScreen owners and shell behavior are audited once there;
counts include wrappers rather than unique popups.
<!-- clubhouse:release-audit:end -->

## Entry point

```text
Route:                   /golf/dashboard/team-hub
Page:                    src/app/golf/(dashboard)/dashboard/team-hub/page.tsx (no session -> login; always ClubhouseHubRoute, with
                         ?tab=, ?task= and ?trip=; the flag and the Fairway branch were removed on 2026-11-14, #2527)
Clubhouse route adapter: src/clubhouse/routes/hub.tsx ClubhouseHubRoute (session, team; no team -> the no-team page, CH-10309)
Server loader:           src/clubhouse/data/hub.ts loadTeamHub (one read for either role; each failed read logs through
                         chLogServer('hub', …) and never throws)
Screen:                  src/clubhouse/screens/hub/TeamHub.tsx (the container) -> parts.tsx (the cards) and sheets.tsx (the forms)
Skeleton:                src/clubhouse/screens/hub/HubSkeleton.tsx (CH-10405, its phone top in the role's shape from
                         HubSkeletonTop.tsx), from team-hub/loading.tsx (ClubhouseSwitch was deleted)
Route error:             src/app/golf/(dashboard)/dashboard/team-hub/error.tsx (the shared RouteErrorBoundary)
```

## End-to-end graph

```text
UI (Home as widgets: TripTile, WeekTile, WaitingOn, PostTile; HubStrip, TaskBoard; Rsvps, Announcement, Tasks, Documents,
    NewAnnouncementLine; ComposeSheet (New announcement and Edit announcement, with DocumentPicks), TripSheet, TripEditSheet,
    TravelerClasses, AssignSheet, ConfirmDelete)
↓
Action (an onX handler in TeamHub, or the sheet's own submit: each calls run() on a useAction and does nothing after it)
↓
Client controller: useAction (offline refusal CH-1903, slow notice CH-1902, chReport + error toast with Retry + haptic).
                   Every follow-up (the optimistic tick and its undo, the open tab, closing and clearing a sheet,
                   router.refresh, the deleted row) is INSIDE the action function, so Retry does it too.
↓
Writes: LIVE_HUB_WRITES (writes.ts), one method per server action
↓
Server actions: src/app/golf/actions/calendar-events.ts (was golf.ts until the 2026-10-08 split, #2176), communication.ts,
                tasks.ts, documents.ts, announcements.ts, travel.ts, player-hub-data.ts, player-notifications.ts,
                unified-notifications.ts, practice-plans.ts
↓
Data: golf_event_attendance, golf_announcement_acknowledgements, golf_task_assignments, golf_documents (+ storage documents),
      golf_announcements (+ recipients), golf_travel_itineraries, golf_tasks
↓
Contract outcomes: CONTRACT.md (Bridge IDs 10ccii, catalog CH-10xxx)
↓
Bridge: recorded, not wired (D-68)
↓
Tests: src/clubhouse/__tests__/hub.test.tsx
```

## Actions

Each action's record is in `config/clubhouse/pages/P010-hub.json` (`actions`),
and the whole list is readable in
`docs/clubhouse/generated/CLUBHOUSE_ACTION_MAP.md`. Offline, every write is
refused before anything is sent (the shell's 10703, CH-1903; 100701). Every
failure toast carries Retry, which runs the whole action again (101401).

| Action | Control | Handler | Service | Data | Contracts |
| --- | --- | --- | --- | --- | --- |
| ACT-P010-REPLY | Going, Maybe, Can't in RSVPs (player) | `onReply` → `reply.run` | `writes.reply` → `respondToEvent` | golf_event_attendance | done 100901 · refused 100601 · optimistic 101301 · Retry 101401 · closed events not offered 100803 |
| ACT-P010-ACKNOWLEDGE | Got it on a post (player) | `onAck` → `ack.run` | `writes.acknowledge` → `acknowledgeAnnouncement` | golf_announcement_acknowledgements | refused 100602 · optimistic 101301 · no toast on success (100901) |
| ACT-P010-COMPLETE-TASK | A task's box (player) | `onToggle` → `complete.run` | `writes.completeTask` → `completeTask` | golf_task_assignments | done 100901 · refused 100603 · optimistic 101301 |
| ACT-P010-UNCOMPLETE-TASK | A done task's box (player) | `onToggle` → `uncomplete.run` | `writes.uncompleteTask` → `uncompleteTask` | golf_task_assignments | refused CH-10011 · optimistic |
| ACT-P010-OPEN-FILE | A file row in Documents | `onOpen` → `open.run` | `writes.openDocument` → `getPreviewUrl` | golf_documents, storage documents | refused 100604 · opens in a tab of its own, closed again on a failure |
| ACT-P010-OPEN-ATTACHMENT | "N attachments" on a post, then a file in the list (both roles) | `Attachments` `toggle` (reads once), `files.open` → TeamHub's `open.run` | `writes.announcementFiles` → `getAnnouncementDetail` (recipient-gated for a player); `writes.openDocument` → `getPreviewUrl` | golf_announcement_documents, golf_documents, storage documents | a failed list says so with Try again · a refused file 100604 · offline 10703 |
| ACT-P010-OPEN-UPDATE | An update row in Updates | `Updates` link `onClick` → `onOpenUpdate` (unread rows only) | `writes.markUpdateRead` → `markNotificationRead(id, source)`, then the badge reads again | notifications, golf_calendar_notifications | the row stops counting as new at once; a failed mark is silent (the bell's rule) |
| ACT-P010-MARK-TRAVEL-SEEN | A player's Travel tab, shown (once a visit) | `travelSeen` effect in TeamHub | `writes.markTravelSeen` → `markTravelSeen`, then the badge reads again | golf_player_notification_state | failure leaves the badge as it was |
| ACT-P010-POST-ANNOUNCEMENT | Post in New announcement (coach), with the files chosen in Attach from Documents | `ComposeSheet` `submit` → `create.run` | `writes.postAnnouncement` → `createEnrichedAnnouncement` (`documentIds`: the chosen files, in the order chosen) | golf_announcements, golf_announcement_recipients, golf_announcement_documents | fields 100501 · 100502 · sending 100202 · done 100901 · refused 100605 · text and files kept 101201 · page reads again 101501 · files not loaded 100619 · no files yet 100412 · only files players can open are offered CH-10314 · the files didn't attach CH-10012 (an error toast with no Retry: the post exists and is never replayed) |
| ACT-P010-EDIT-ANNOUNCEMENT | Edit announcement in a post's More menu, then Save changes (coach) | `Announcement` `onEdit` → `ComposeSheet` (edit) `submit` → `save.run(id, input)` | `writes.editAnnouncement` → `updateAnnouncement` (headline, message, acknowledgement; urgency as posted) | golf_announcements | field 100501 · saving 100206 · done 100901 · refused 100618 · words kept 101201 · card shows it at once, then the page reads again 101501 · Retry 101401 |
| ACT-P010-PLAN-TRIP | Publish in Plan a trip, the board's four steps: Event, Travelers, Logistics, Itinerary, with Back and Next (coach) | `TripSheet` `submit` → `plan.run` (the trip once, kept by id; then the travelers) | `writes.planTrip` → `createGolfTravelItinerary` (with `event_id`); `writes.setTripTravelers` → `setGolfTripTravelers` (the trip's own list, or the whole team), and for a trip with an event `writes.setTravelers` → `updateGolfEvent` (`addAttendeeIds`, `removeAttendeeIds`) | golf_travel_itineraries, golf_trip_travelers, golf_event_attendance | fields 100503 to 100506 · nobody chosen CH-10111 · saving 100203 · done 100901 · refused 100606 · text kept 101201 · reads again 101501 · classes during the trip CH-10110, CH-10212, CH-10315, CH-10407 |
| ACT-P010-EDIT-TRAVELERS | Save travelers in Edit travelers, opened by Edit on Travel's Travelers card (coach) | `TripTravelersSheet` `submit` → `save.run` | `writes.setTripTravelers` → `setGolfTripTravelers` | golf_travel_itineraries (`whole_team`), golf_trip_travelers | nobody chosen CH-10111 · refused CH-10014 · choices kept · classes during the trip CH-10110, CH-10212, CH-10315, CH-10407 · reads again |
| ACT-P010-TRAVELER-CLASSES | The Travelers step and the Itinerary summary of Plan a trip (coach): which chosen travelers have a class during the trip. A read, asked once the travelers settle and again when they or the days change | `TripSheet` → `useClassCheck` (350ms settle, stale answers dropped) → `ClassClashes` | `writes.travelerClasses` → `getTravelerClassConflicts` (travel.ts): coach staffed on the team, every traveler on its active roster, then the availability layer's busy periods of type `class` for each traveler with an account | golf_player_classes (through `getUserBusyPeriodsWithStatus`: synced meetings, unsynced classes, academic exclusions), golf_events (class occurrences), golf_team_members, golf_players | warning CH-10110 · not loaded CH-10212 · none CH-10315 · asking CH-10407 · never blocks Publish |
| ACT-P010-TRAVELERS-AUDIENCE | "<trip> travelers · N" in New announcement's Send to (coach) | `ComposeSheet` `travel` (the next upcoming trip with known travelers) | `writes.postAnnouncement` with those player ids | golf_announcements | hub.test › next trip's travelers |
| ACT-P010-ASSIGN-TASK | Assign in Assign a task (coach) | `AssignSheet` `submit` → `give.run` | `writes.assignTask` → `createTask` | golf_tasks, golf_task_assignments | fields 100507 · 100508 · assigning 100204 · done 100901 · refused 100607 · text kept 101201 · reads again 101501 |
| ACT-P010-UPLOAD-FILE | Add files in the Documents workspace, or a file dropped on it (coach; `accept` is Fairway Documents' list), then Upload in the sheet | `onUpload` → `uploadRefusal` (type or over 25 MB: an error toast by name, not sent) → `UploadSheet` (name, folder, who can open it) → `onSend` → `upload.run` (once per file sent) | `writes.uploadDocument` → `prepareGolfDocumentUpload`, a signed PUT, then `createGolfDocument` | storage documents, golf_documents, golf_document_versions | uploading 100201 · done 100901 · refused 100608, per file · no name 100511, 100512 · reads again 101501 |
| ACT-P010-EDIT-FILE | Rename, Move, Only coaches and Share with players in a file's menu (coach; not on a practice plan's row) | `FileSheet` `submit`, `readers.run` | `writes.editDocument` → `updateDocument` | golf_documents | done 100901 · refused 100626 · the row changes on success only · reads again 101501 |
| ACT-P010-REPLACE-FILE | Replace file in a file's menu (coach) | `onReplaceFile` → `uploadRefusal` → `replace.run` | `writes.replaceDocument` → `prepareGolfDocumentUpload`, a signed PUT, then `replaceGolfDocumentFile` | storage documents, golf_document_versions, golf_documents | uploading 100201 · done 100901 · refused 100608 · reads again 101501 |
| ACT-P010-DELETE | Delete in the confirm dialog (coach) | `onConfirmDelete` → `remove.run` | `writes.deleteAnnouncement` → `deleteAnnouncement`, `writes.deleteTask` → `deleteTask`, `writes.deleteDocument` → `deleteGolfDocument` | golf_announcements, golf_tasks, golf_documents | confirm 101101 · 101102 · 101103 · done 100901 · refused 100609 · row leaves on success only · reads again 101501 |
| ACT-P010-TRY-AGAIN | Try again on a failed-read notice | `RefreshNotice` → `router.refresh` | the server route, read again | (every read) | recovery 101402 · failed notices 100610 to 100616 |

## Components

| Path | Purpose | States |
| --- | --- | --- |
| `screens/hub/TeamHub.tsx` | The container: header, tabs, the empty page, the optimistic state and every action; holds the post open in the edit sheet and the edits that have landed | 100101, 100102, 100410, CH-10305, CH-10306, every toast |
| `screens/hub/parts.tsx` | `Rsvps`, `Announcement` (a coach's More menu: Edit announcement, Delete announcement), `TripPass`, `Updates`, `Tasks`, `Documents`, `NewAnnouncementLine` | 101xx empties and 102xx notices, CH-10401 |
| `screens/hub/widgets.tsx` | Home as widgets (owner, 2026-10-21): `TripTile`, `WeekTile`, `WaitingOn`, `PostTile` | — |
| `screens/hub/band.tsx`, `hub-summary.ts` | The strip under the title and the coach's task board, and the rules behind them and Home's widgets | — |
| `screens/hub/trip-edit.tsx` | `TripEditSheet`: edit a saved trip | — |
| `screens/hub/HubSkeletonTop.tsx` | The phone skeleton's top in the role's shape | CH-10405 |
| `screens/hub/radio.ts` | Roving radio groups (one Tab stop, arrow keys) | — |
| `screens/hub/sheets.tsx` | `ComposeSheet` (New announcement, and the same sheet in edit mode: two instances, so a new post's draft survives an edit), `DocumentPicks` (chips and the list to attach from), `TripSheet`, `AssignSheet` (each with its own action), `ConfirmDelete` | 101xx validation, CH-10209, CH-10311, CH-10402 to CH-10404, CH-10406, CH-10501 to CH-10503 |
| `screens/hub/upload-rules.ts` | `HUB_UPLOAD_TYPES` / `HUB_UPLOAD_ACCEPT` (the bucket's and Fairway Documents' types), `HUB_UPLOAD_MAX_BYTES` (25 MB), `uploadRefusal` | the refusal toasts |
| `screens/hub/TravelerClasses.tsx` | `useClassCheck` (the read, its settle time, dropping an answer for travelers or days no longer on screen) and `ClassClashes` (the warning row and what else the check can say) | CH-10110, CH-10212, CH-10315, CH-10407 |
| `data/hub-shape.ts` | `tripWindow` (the days a trip covers), `checkKey`, `clashSummary` (the lines, three at most): plain functions the sheet and the tests share | — |
| `screens/hub/writes.ts` | The writes interface and `LIVE_HUB_WRITES`; preview and tests pass their own set | — |
| `screens/hub/HubSkeleton.tsx` | Route skeleton | CH-10405 |
| `routes/hub.tsx` | Route adapter and the no-team page | CH-10309 |

## Hooks

| Path | Type | Used by |
| --- | --- | --- |
| `src/clubhouse/lib/use-action.ts` (`useAction`, `normalise`) | Clubhouse | TeamHub, the sheets (`ComposeSheet` runs one action to post and one to save an edit) |
| `src/clubhouse/lib/use-phone.ts` (`useChPhone`) | Clubhouse | TeamHub, Modal |
| `src/clubhouse/shell/phone-chrome.tsx` (`PhoneTop`, `useBackFromMore`) | Clubhouse | TeamHub |
| `src/clubhouse/lib/haptics.ts`, `track.ts` | Clubhouse | throughout |

There are no realtime hooks: the page is read once on the server.

## Services / server actions

| Name | Path | Existing/New/Held | Purpose |
| --- | --- | --- | --- |
| respondToEvent | actions/calendar-events.ts (was golf.ts) | Existing (Calendar's reply) | a player's reply |
| acknowledgeAnnouncement | actions/communication.ts | Existing | Got it |
| completeTask, uncompleteTask, createTask, deleteTask | actions/tasks.ts | Existing (uncompleteTask new 2026-09-30) | a player's check, a coach's assign and delete |
| getPreviewUrl, prepareGolfDocumentUpload, createGolfDocument, updateDocument, replaceGolfDocumentFile, deleteGolfDocument, getDocuments | actions/documents.ts | Existing | the files; the same `getDocuments` read (already in the page's data) is what Attach from Documents lists, so it has no read of its own |
| createEnrichedAnnouncement, updateAnnouncement, deleteAnnouncement, getAnnouncementsWithMeta | actions/announcements.ts | Existing (`createEnrichedAnnouncement` returns `attachmentsError` beside the id when the files did not link, 2026-09-30) | a coach's posts (with `documentIds` for the files attached), the fix to a post's wording, and their receipts |
| createGolfTravelItinerary | actions/travel.ts | Existing | Plan a trip |
| setGolfTripTravelers | actions/travel.ts | New 2026-12-22 | the whole team or the players on one trip, saved together by `set_golf_trip_travelers`; without that migration it says it can't be kept yet |
| updateGolfTravelItinerary, deleteGolfTravelItinerary | actions/travel.ts | Existing | Edit a trip (`TripEditSheet`) and delete one (`writes.deleteTrip`, through ACT-P010-DELETE's dialog) |
| deletePracticePlan | actions/practice-plans.ts | Existing | delete a practice plan listed in Documents (through ACT-P010-DELETE's dialog) |
| getTravelerClassConflicts | actions/travel.ts | New 2026-09-30 | the trip builder's class check: a coach's read of the chosen travelers' classes that overlap the trip, returning only `{ playerId, title, days, time }` (no name, avatar, instructor, room or other busy time) |
| getPlayerHubSummaryData | actions/player-hub-data.ts | Existing (the player hub's aggregate) | a player's events, trips, tasks and posts |
| getPlayerHubAnnouncements | actions/player-notifications.ts | Existing | a player's posts when the aggregate fails |
| getUnifiedNotifications, markNotificationRead | actions/unified-notifications.ts | Existing (the bell's feed and its open) | Updates, and opening one |
| getAnnouncementDetail | actions/announcements.ts | Existing (production's announcement card) | a post's attachments, listed on request |
| markTravelSeen | actions/player-notifications.ts | Existing (production's Travel page) | a player's Travel tab clears the travel part of the badge |
| markAnnouncementsSeen | actions/player-notifications.ts | Existing | a player's Announcements tab clears the posts it showed from the badge |

## Data resources

### DATA-HUB

```text
Tables:   golf_teams, golf_team_settings (timezone), golf_team_members and golf_players (names), golf_documents,
          golf_announcements with their recipients, acknowledgements and documents (golf_announcement_documents: written by a
          post's attachments, never by an edit), golf_event_attendance, golf_events (with `end_time` and `all_day`, for the days
          an event runs), golf_player_classes (only the chosen travelers', only while a trip is planned, through the availability layer),
          golf_travel_itineraries, golf_tasks, golf_task_assignments, golf_coaches (authors), the bell's notifications
RPCs:     get_player_hub_events, get_player_hub_announcements (through the player aggregate)
Storage:  documents (private, a signed link per file)
Realtime: none
Cache:    none; a change that lands reads the page again (router.refresh)
RLS:      the RLS-scoped client throughout; the server actions check the caller first
Read path:  the loader, on the server, in rounds (102101); a player's are their own (100802)
Write path: the server actions above, through writes.ts
```

## Held dependencies

None. The design's Pin to the top, Schedule and Mandatory each need data or an
action change the owner has not approved (Q-70, Q-71).

## Impact notes

- `respondToEvent`, `acknowledgeAnnouncement`, `completeTask`, `createTask` and
  the document actions were shared with Fairway's Calendar, Team Hub and coach
  pages until Fairway's retirement on 2026-11-14; they are still shared with
  Calendar and Messages.
- A player reads only their own tasks and trips, and published posts sent to them
  (20261223080200). The aggregate adds the team's other trips by name, place and
  dates from `golf_team_trips_in_brief`.
- `getPlayerHubSummaryData` is the player hub's own aggregate; the loader relies
  on its shape, and on it throwing when the events, travel or tasks read fails
  (the loader catches that and flags those three sections). Its trips select no
  `event_id`, so the loader reads each trip's event itself (`tripEventIds`,
  `golf_travel_itineraries` by id); a failed read leaves "You" unknown (C-19).
- A player's write (Got it, a task's tick or untick) reads the shell's badge
  again (`useNotificationBadges().refetch`), as production's hub does.
- Updates link only to addresses inside GolfHelm (`isSafeInternalPath`, on the
  server), as the bell follows them.
- A Clubhouse upload stores the file's MIME type in `file_type`
  (`resolveMimeType`), as Fairway's Documents does; the file label reads a MIME
  type or an extension (`fileKind`).
- The announcements a coach posts go to the coach's active team as the server
  action resolves it (`resolveCoachTeamIdWithCookie`), while this page's team
  comes from `resolveClubhouseTeam`; both read the active-team cookie, and
  nothing here proves they can never differ.
- An edit changes only headline, message and acknowledgement
  (`updateAnnouncement` takes no audience and no attachments), and sends the
  post's urgency back as it was read (`ChHubAnnouncement.urgency`): Messages
  posts `urgent`, and a fixed `normal` would downgrade those. New announcement
  offers only documents players can open (`ChHubFile.isPublic`, from
  `is_public`), which Fairway's composer does not check (Q-83): a coach-only
  file is left out of the list, and a line says how many (CH-10314).
- `createEnrichedAnnouncement` links the files in a separate insert after the
  post exists. When that insert fails the post stands, `success` stays true and
  `attachmentsError` is set; Clubhouse says so once (CH-10012) and offers no
  Retry, since the post is not replayed. Fairway's composer and Messages ignore
  the field, as they did the failure. The recipients insert just above it also
  discards its error (found, not changed here).
- `getTravelerClassConflicts` is a new read of student data, gated three ways (a
  coach staffed on the team, every traveler on the team's active roster, only
  the chosen travelers asked about) and sends only the class and its hours. A
  player's classes stay visible to the coach who could already read them under
  `golf_classes_select_coaches`; nothing widens.
- Every follow-up to a write lives inside its `useAction` function. Anything
  added after `await x.run()` in a handler is skipped when the toast's Retry
  lands (101401).
