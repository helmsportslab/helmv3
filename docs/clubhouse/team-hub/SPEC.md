# Team Hub "Next up": content and behaviour spec

Route unchanged: `/golf/dashboard/team-hub?tab=…`. Desktop and phone, coach and
player. Every label and line below is today's copy (with its CH- code) unless
marked **New**. Prototype: `prototype.html` (open it in a browser; the toolbar
switches role, device, data state and tab).

## 1. Look

| Thing | Value |
| ------- | ------- |
| Card | Ivory surface (`--ch-bg-surface`), 0.5px edge ring, two-layer soft shadow, radius 22px phone / 18px desktop. No gloss, glass, gradient bars or thick left borders. |
| Focal card | Forest `--ch-feature-bg` (#14512f family), ivory ink (`--ch-feature-ink`, 7:1+). One per tab at most. |
| Brass | `--ch-hub-brass-ink` (proposed, #644813 on ivory, 7.9:1) for the countdown, "Draft · Only coaches" and class clashes. The prototype's #7a5a1c is 5.9:1 and is only used as a fill. |
| Icon squares | Filled forest square, ivory Lucide glyph, 32px (phone 30px), radius 9px. Empty states use a 48px one. |
| Type | Instrument Sans. Tab label 15/600, card heading 13/600 uppercase-free (sentence case), body 15/1.45 phone, figures tabular. |
| Targets | 44pt minimum, inputs 16px. Phone body text 7:1 or better. |
| Layout | Desktop: tab bar under the page title, content max 1120px. Home two columns 1.62fr / 1fr, Travel and Announcements 1.62fr / 1fr. Phone: one column, 16px side margin, tab bar sticky under the top bar. |

## 2. Tabs

| Tab | Label (desktop) | Label (phone, `HUB_TAB_SHORT`) | Badge, coach | Badge, player |
| ----- | ----------------- | ------------------------------- | -------------- | --------------- |
| home | Home | Home | none | none |
| ann | Announcements | Posts | posts with players who haven't acknowledged (`unackedPostCount`) | posts the player still has to acknowledge |
| travel | Travel | Travel | none | none |
| docs | Documents | Docs | none | none |
| tasks | Tasks | Tasks | overdue tasks (`overdueTaskCount`) | open tasks; the badge turns brass when any is overdue |

- Badges hide while loading, on first run, and on a tab whose read failed (never
  a guessed 0). They change the moment the person acts (acknowledge, tick,
  delete), counted from local state, then confirmed by the next read.
- Same five tabs for both roles (`HUB_TABS`). Unknown `?tab=` opens Home
  (`parseHubTab`).

### 2.1 Switching

1. Press a tab: the thumb moves first (CH-10603), then the panel swaps. Detail
   in MOTION.md §1–2.
2. `?tab=` is replaced (no new history entry), as today.
3. Scroll position is remembered per tab for the session and restored on return.
   Pressing the current tab scrolls it to the top (iOS habit).
4. Travel remembers the last trip opened (`?trip=`), so going back to Travel
   shows the same trip.
5. Keyboard: Left/Right move between tabs and select (automatic activation, as
   Segmented does today), Home/End jump to the ends. One Tab stop (roving
   tabindex). The panel is `role="tabpanel"` labelled by its tab.
6. Deep links: `?tab=ann&compose=1` opens New announcement; `?trip=<id>` opens
   that trip on Travel, else the panel says "That trip isn't here" (CH-10391);
   `?task=<id>` opens Tasks with that row expanded, else "That task was removed"
   (CH-10390).

### 2.2 The main button follows the tab (coach only)

| Tab | Main button |
| ----- | ------------- |
| Home, Announcements | New announcement |
| Travel | Plan a trip |
| Documents | Desktop: none (the drop zone is the action). Phone: Upload a document |
| Tasks | Assign a task |

No main button while loading, on first run before the page empty's own button,
or on a tab whose read failed. Players have no main button.

## 3. Home

Four cards, in this order. Desktop: 1 and 2 in the left column, 3 and 4 in the
right. Phone: one column, same order.

### 3.1 Focal card (forest)

| State | Content |
| ------- | --------- |
| A trip is coming | Eyebrow "Next trip", countdown figure in brass on its own chip ("3 days", "Tomorrow", "Today"; counts up), trip name, destination, dates. Rail of three stops: **Leaves** (day · time · from), **Stays** (hotel), **Home** (day · time). Coach: traveler faces + "8 travelers"; player: "You're traveling" or nothing when not invited. Buttons: Itinerary (opens Travel on that trip), Edit trip (coach). Pager "1 of 2" when more than one upcoming trip. |
| No trip | Eyebrow "Up next", the next event (title, day · time · place), Open event. Under it the team-away line from today's Home when the team is away. |
| Nothing upcoming at all | The card is left out; card 2 moves up. |

### 3.2 Waiting on (coach) / Your queue (player)

- First line carries today's strip figures (replies owed, posts unacknowledged,
  tasks open), each a number that counts up.
- Coach rows: one per player who owes something (from `ledger`), name + what
  they owe in words ("2 replies · 1 post"), expandable to the items. Everyone
  else folds into one line: "Everyone else is square" (**New**).
- Player rows: replies (Accept, Maybe, Decline), posts (Got it), tasks (tick).
  An answered row leaves (MOTION §5).
- Quiet (**New**): coach "Everyone is square. No replies, posts or tasks are
  waiting."; player "Nothing is asked of you".
- A list in `ledger` that is null says its read failed in that row's column,
  never "none".

### 3.3 Next 7 days

Day list from `week.days`. Each day: weekday + date, events (time, title,
place), a "Required" tag on mandatory events, reply meter (coach: going of
invited) or your reply (player). Trip days carry the trip name. Quiet (**New**):
"Nothing on the calendar in the next 7 days."

### 3.4 Latest post

The newest announcement (title, byline, 2 lines), with the newest 3 updates
folded in below. Player: a Files row with the newest file.

### 3.5 Page empty (first run, nothing in any card)

Coach: "Nothing posted yet" (CH-10305) + Plan a trip. Player: "No team updates
yet" (CH-10306). Green 48px icon square above, no other cards.

## 4. Announcements

| Piece | Coach | Player |
| ------- | ------- | -------- |
| Compose line | "Post to the team…" line at the top (**New**), opens New announcement | none |
| Lead post | Urgency chip (high/urgent only), byline, date, title, body, attachments as chips (each opens the file; failure toasts CH-10004) | same, plus Got it when it asks for acknowledgement |
| Read margin (desktop) | Right column: "Acknowledged" (or "Read" when no ack asked), big "X of 10" (counts up), track, "N players haven't yet", the names, **Remind them** (**New**, OPEN-DECISIONS #1), or "Everyone has." | none |
| Read line (phone) | Under the post: not-yet faces (max 5 + "+N") and "X of 10 acknowledged" | none |
| ⋯ menu | Edit, Delete. Delete confirm: "Players can no longer see it. This can't be undone." | none |
| Earlier posts | One card, rows: date, ack meter, title, 2-line body | rows with Got it or "Acknowledged" |

- Got it morphs to a green "Acknowledged" with a 300ms pop, then the badge drops
  by one. In Your queue the row leaves.
- Empty (CH-10307) "No announcements yet": coach "Post one and see who has read
  it." + New announcement; player "Posts from your coaches show here."

## 5. Travel

1. **Trip picker** (only when more than one upcoming trip): desktop right column
   "Later trips", phone a horizontal row under the focal card. Each opens that
   trip and is remembered.
2. **Focal trip card**: as Home 3.1.
3. **Itinerary**: three facts with icon squares: bus (time and lot), bed (hotel
   and town), clock (back time). Then the day by day as a dotted timeline from
   the trip's calendar days (`tripEvents` for that trip).
   - No hotel or bus yet (**New**): coach "Add the hotel and bus time and
     players see them here." + Edit trip; player "Your coaches haven't added the
     hotel and bus time yet."
4. **Travelers** (coach): "8 of 10", class clash rows from `TravelerClasses` in
   brass ("Eli has CHEM 102 lab Fri 9:00–10:15 AM. They'd miss it to travel."),
   traveler grid, "Not traveling:" names, Edit.
5. **Travel documents** (player, desktop right column; phone below Itinerary):
   files in the Travel folder.

- Trip missing (`?trip=` not found): "That trip isn't here" (CH-10391) + Back to
  trips.
- Empty (CH-10308) "No trips planned": coach "Plan a trip and players see the
  itinerary here." + Plan a trip; player "Trips your coaches plan show here with
  the bus time and hotel."

## 6. Documents

- Coach drop zone at the top: "Drop files to share with the team" (phone "Tap to
  add files"), hint "PDF, Office files, images, video or zip, up to 25 MB"
  (**New**; matches `HUB_UPLOAD_TYPES` and `HUB_UPLOAD_MAX_BYTES` in
  `upload-rules.ts`). Dragging over it lights its edge forest. Uploading:
  "Uploading…" with a progress bar in the zone and a pending row in its folder.
- Folder sections (Travel, Team, Policies, then any other in name order) with a
  file count. Row: kind icon square, title, line, size.
  - Coach line: "Shared with players · Oct 10" or "Draft · Only coaches"
    (brass).
  - Player: shared files only, line is the date.
- Row ⋯ (coach): Open, Delete. Delete confirm: "Players can no longer open it.
  This can't be undone."
- Toasts: "Couldn't open {file}" (CH-10004); "Couldn't upload {name}" + "Check
  the file is under 25 MB and try again." (CH-10008); "Couldn't delete {name}"
  (CH-10009).
- Empty (CH-10304) "No documents yet": coach "Files you share show here in
  folders." (drop zone stays above); player "Files your coaches share show
  here."

## 7. Tasks

### Coach

- Board on top: three figures (open, overdue, complete; count up), "Player
  assignments: X of Y done", track, and the untouched line from today ("3 tasks
  nobody has started").
- Rows: title, due ("Fri 17", "Tomorrow") or "Overdue" in brass-red, done meter
  ("4 of 9"), chevron. Expand: "Not done yet" + names, **Remind** (**New**,
  OPEN-DECISIONS #1), Delete task. Delete confirm: "It comes off every player's
  list. This can't be undone."
- Empty (CH-10303): "No tasks assigned" / "Assign a task and see who has done
  it." + Assign a task.

### Player

- Two sections: To do (overdue first, then by due) and Done.
- Tick: the row leaves To do (MOTION §5), a toast "Task done" with Undo for 4
  seconds; Undo puts it back where it was. A Done row can be unticked.
- Empty (CH-10303): "No tasks right now" / "Tasks your coaches assign show here
  with their due date." Everything done (**New**): "All done" / "You've finished
  every task your coaches assigned."

## 8. Loading and errors

| State | What shows |
| ------- | ----------- |
| Loading | Skeletons shaped like the real cards (focal card block, list rows with a 32px square and two bars). Slow shimmer; Reduce Motion a gentle opacity pulse. Screen readers hear "Loading Team Hub" once. No badges, no main button. |
| One read failed | That card keeps its heading and says "Couldn't load {what}." with "Everything else on this page is up to date." and Try again. |
| More than one failed (CH-1209) | One line under the header: "Couldn't load announcements, travel and the next 7 days. The rest is up to date." with one Try again. Each failed card keeps its heading and the notice, without its own button. |
| Offline | Today's `useOfflineRetry` / `OFFLINE_LINE` unchanged. |
| Try again | Card goes back to its skeleton, then fills. Failure again keeps the notice. |

Reads map to cards: `announcements` → Latest post, Announcements; `trips` →
focal card, Travel; `week` → Next 7 days; `rsvps` + `ledger` → Waiting on / Your
queue; `documents` → Documents, Files row; `tasks` → Tasks; `updates` → Latest
post's updates.

## 9. Implementation map (for the build session)

Read with PLACEMENT.md (piece by piece) and SCREENS.md (what to capture).
Everything here is against the PR #2980 branch (`main` at 9b8db0f). App code is
**not** changed by this package.

### 9.1 Route and entry

| Thing | Path | Change |
| ------- | ------ | -------- |
| Page | `src/app/golf/(dashboard)/dashboard/team-hub/page.tsx` | none: still reads `tab`, `task`, `trip` and renders `ClubhouseHubRoute` |
| Loading / error | `…/team-hub/loading.tsx`, `…/team-hub/error.tsx` | loading uses the new skeleton shapes (§8) |
| Route component | `src/clubhouse/routes/hub.tsx` | none beyond passing `phone` if the screen needs it |
| Tabs and parser | `src/clubhouse/lib/hub-tabs.ts` | add `hubTabDir`, `hubTabBadge`, `hubMainAction`, `failedReads`, `hubIsFirstRun` from `components/hub-tab-logic.ts` (or a sibling `hub-tab-logic.ts`) |
| Screen | `src/clubhouse/screens/hub/TeamHub.tsx` (845 lines) | head + tab bar + panel swap replaced by `components/TeamHubTabs.tsx`; per-tab bodies rebuilt as below |

### 9.2 Today's components and what replaces them

| Today | File | Becomes |
| ------- | ------ | --------- |
| `HubStrip` (today's figures strip) | `band.tsx` | figures move into the first line of Waiting on / Your queue (§3.2); strip removed |
| `TaskBoard` | `band.tsx` | Tasks board (§7), same `taskFigures` / `untouchedLine` from `hub-summary.ts`, figures through `HubCount` |
| `TripTile` | `widgets.tsx` | Home focal card (§3.1) |
| `WaitingOn`, `QueueTile` | `widgets.tsx` | Waiting on / Your queue (§3.2); keep `ledgerSorted`, `owedBy`, `lateBy`, `queueOf` |
| `WeekTile` | `widgets.tsx` | Next 7 days (§3.3); keep `firstBusyDay`, `dayHolds` |
| `PostTile`, `FilesTile`, `TasksTile` | `widgets.tsx` | Latest post (§3.4) with files row; TasksTile retires (Tasks tab carries it) |
| `Announcement`, `Acknowledgement`, `NewAnnouncementLine` | `parts.tsx` | Announcements lead post + read margin + earlier posts (§4); `NewAnnouncementLine` becomes "Post to the team…" |
| `TripPass` | `parts.tsx` | Travel focal card + itinerary + timeline (§5) |
| `ClassClashes`, `useClassCheck` | `TravelerClasses.tsx` | unchanged, rendered in the Travelers card |
| `Documents` | `parts.tsx` | Documents tab (§6); upload via `upload.ts` + `upload-rules.ts` unchanged |
| `Tasks`, `useTaskSave` | `parts.tsx` | Tasks tab (§7); `useTaskSave` keeps the tick/untick writes |
| `Updates` | `parts.tsx` | folded into Latest post |
| `ReplyChoices`, `repliesLine` | `parts.tsx` | reused in Your queue and Next 7 days |
| `HubSkeleton`, `HubRouteSkeleton`, `HubSkeletonTop` | `HubSkeleton.tsx`, `HubSkeletonTop.tsx` | card-shaped skeletons (`components/hub-states.tsx`) |
| `ComposeSheet`, `TripSheet`, `AssignSheet`, `ConfirmDelete` | `sheets.tsx` | **unchanged**; ConfirmDelete gets the three lines from `hub-copy.ts` |
| `TripEditSheet` | `trip-edit.tsx` | unchanged |
| Writes | `writes.ts` (`LIVE_HUB_WRITES`) | unchanged; Remind needs a new write (OPEN-DECISIONS #1) |

### 9.3 Data each tab uses

All from `loadTeamHub` in `src/clubhouse/data/hub.ts`, one load for the page.

| Tab / card | `ChTeamHub` field | Underlying read |
| ------------ | ------------------- | ----------------- |
| Home focal, Travel | `trips` | `golf_travel_itineraries` (+ `golf_events`, `golf_event_attendance` for travelers) |
| Travel day by day | `tripEvents` (coach only today: OPEN-DECISIONS #9) | `golf_events`, `golf_event_attendance` |
| Waiting on (coach) | `ledger`, `pulse`, `playersError` | `golf_team_members`, `golf_event_attendance`, `golf_announcement_acknowledgements`, `golf_task_assignments`, rounds |
| Your queue (player) | `rsvps`, `announcements`, `tasks` | `golf_events` + attendance; `getPlayerHubAnnouncements` (newest five posts of 30 days) plus every older post still owed (`data/owed-acks.ts`, the definition Home and Messages share); `golf_tasks` |
| Next 7 days | `week`, `rsvps` | `golf_events` (classes excluded), attendance |
| Announcements, Latest post | `announcements` (`notAcked`, `ackCount`, `recipients`) | `getAnnouncementsWithMeta`, `golf_announcement_recipients`, `golf_announcement_acknowledgements` |
| Latest post updates | `updates` | `getUnifiedNotifications` |
| Documents, files row | `documents.folders` (`isPublic`) | `getDocuments(teamId, { plans: true })` |
| Tasks | `tasks` (`status`, `done`) | `golf_tasks`, `golf_task_assignments` |

Each slice has `error`; a failed slice drives §8. No new query is needed except
Remind (new write) and the player's trip events (widen `tripEvents`).

### 9.4 Build order

1. **Logic and tokens**: `hub-tab-logic.ts` + unit tests (direction both roles,
   badge hidden on error/loading, player late badge, main action per tab and
   phone, banner list wording, first run). Merge `tokens-proposed.css` into
   `styles/tokens.css`; add `CH_HUB_CASCADE`, `CH_HUB_COUNT` to `lib/motion.ts`
   as named exceptions.
2. **Shell**: `TeamHubTabs` (Segmented with badges + Swap slide + scroll
   memory), `HubStep`, `HubCount`, `use-count-up.ts` + a test for `bezierAt`.
   Behind a flag, old bodies inside.
3. **States**: `hub-states.tsx` for every tab: loading, one failed, several
   failed (banner), each empty, first run.
4. **Home** → **Announcements** → **Travel** → **Documents** → **Tasks**, each
   with its empty and quiet lines.
5. **Motion pass**: list leave/arrive, Got it pop, row expand, ⋯ menu; check all
   three motion modes.
6. **Capture** every row of SCREENS.md (WebKit, 1440 desktop and 390 iPhone,
   light; dark for the focal card and states).
7. **Remind** once OPEN-DECISIONS #1 is decided. Update hub docs and STATUS.md.
   Remove the flag.

Checks before calling it done: `npm run clubhouse:check`, the hub unit tests,
contrast 7:1 for phone body text, every target 44pt, no text under 11pt.
