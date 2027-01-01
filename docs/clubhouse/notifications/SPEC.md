# Notifications panel spec (phone): one at a time

Direction chosen by Nick on 2026-12-13: "I like the one at a time and you can
swipe to dismiss or you can click more and the whole thing will pop up".
Everything below serves that one direction; the other prototype options are
reference only.

Source of truth for data and behaviour today: `main` at 9b8db0f. Where this spec
keeps today's behaviour it says "as today" and names the file, so nothing is
re-invented.

## 1. Where it lives

- Opens from the bell in the top bar, as today (`shell/Bell.tsx`). The sheet
  drops from under the top bar over the page; the page scales to 0.94 and dims
  behind a scrim. It is a modal with a focus trap; Esc, the scrim, the bell and
  a drag up close it, as today.
- One sheet, two views that swap in place: **Focus** (one card at a time) is
  what the bell opens to whenever there are unread items that aren't kept for
  tomorrow. **List** (briefing, New, Kept until tomorrow, Earlier) is one tap
  away through "All", and is what the bell opens to when nothing is waiting.
  Neither view changes the URL.

## 2. List view, top to bottom

| Part | Shows when | Copy |
| ------ | ----------- | ------ |
| Head | always | "Notifications" (title). Right side: **Mark all read** button, only when unread > 0 (as today, Bell.tsx:681). |
| Held row (players) | player, not a preview, `day.held.count > 0` (as today, BellHeldRow.tsx) | "2 updates held until 11:50 AM" + **Deliver now**. Unchanged component, moved above the briefing. |
| Briefing card | unread not kept > 0 | Kicker: "Newest 9 min ago" (stays this way until a last-seen time is stored; see OPEN-DECISIONS). Title: "5 unread" (excludes items kept until tomorrow). Line: the kind list (§4). Button inside the card: **Go through 5** (the whole card is also the button). |
| Older-unread note | `badge unread > listed unread` (as today, CH-1307) | "3 older unread aren't listed here. Mark all read clears them." Under the briefing, quiet ink, with Show them (Show it for one): reads the feed further back, adds them to New in time order and moves focus to the first. Once some are shown, what is left is offered at the end of New. If that read fails: "Older notifications didn’t load", Try again. The end of the cards says "3 older unread are still waiting. The list can show them.", never "All clear". |
| New list | unread > 0 | Section label "New". One row per unread item, newest first, no grouping by kind (the briefing line already counts kinds). |
| Caught-up block | unread = 0 and read items exist | Check in a pale green well, "You're all caught up", "Earlier items are below." |
| Earlier list | read items exist | Section label "Earlier". Read rows, newest first, compact. |
| Empty | no items at all | As today (CH-1302): "You're all caught up" / "Messages, events, reminders and CoachHelm updates show up here." |
| Loading | first load | As today (CH-1401), the kit `SkelRows`, no shimmer. |
| Error | list failed | As today (CH-1201): `InlineNotice` "Notifications didn't load" / "Try again." with retry. No briefing, no count in the head. |

### Row (New and Earlier)

Since 1 Jan 2027 (More detail, round 2) a row carries the top card's detail,
drawn by
`shell/BellRow.tsx` in Up next, New and Earlier:

- **Seat.** A person's notice keeps their coin. A kind's notice leads with its
  one figure on a green seat: the day (event, trip, tournament, qualifier, due
  task) or the score (round). No figure: the kind's tile. Read or cancelled: the
  quiet seat.
- **Facts** under the words: when and where; a bar with "6 of 11 going", "done"
  or "acknowledged" for a coach; the player's own answer as a chip; class,
  handicap and home for a joiner; the best and worst part of a round against the
  Tour; the chat for a message. Nothing is drawn for a fact the read didn't
  return.

The older notes below still hold where they don't differ.

- Left: 36px rounded-square well with the kind icon (Lucide, as
  `CH_NOTIFICATION_KIND` in BellStacks.tsx:17-25). Unread well = solid forest
  with ivory glyph; read well = pale green with forest glyph.
- Middle: title (one line, 15/20 semibold), body (two lines max, 14/19,
  `ink-2`), team label when the item is from another team (as today,
  `.ch-bst-card__team`).
- Right, New rows only: a quiet button with the kind's button word (§4). It does
  the same as tapping the row: mark read, close, go to `action_url`. It is there
  so the next step reads at a glance. Hit area 44pt.
- Time: short style as today ("Now", "9m", "2h", "3d", then date; `lib/dates.ts`
  relativeTime short).
- Swipe left on a New row past 34% of its width or at a 650 px/s throw: **Mark
  read** (as today, BellStacks.tsx:308). Use the kit `SwipeRow` with a
  `trailing` action `{label: 'Mark read', tone: 'accent'}`; the row's `Menu`
  carries the same action (kit rule). Earlier rows don't swipe.
- Screen reader: "Unread, " prefix on unread rows (as today).

## 3. Focus view (the default)

The bell opens here. The queue is a snapshot of the unread items that aren't
kept, oldest first, so the person works forward in time (`buildFocusQueue`,
components/bell-briefing.ts; change its sort to oldest first).

| Part | Copy / behaviour |
| ------ | ------------------ |
| Top bar | Left: "All" (goes to List). Centre: "2 of 5" in tabular figures; "Done" at the end. |
| Progress | One 4px segment per item. Green when read or opened, gold when kept, tinted for the current one. |
| Card (compact) | Avatar 44 + sender 17/22 + "Kind · 9 min ago" 13/18; headline 20/26 when the kind has one; **one meta line** for the kind (§11, `metaLine()`), 15/22, three lines at most. Two buttons: **More** (secondary, chevron down) and the kind's button word (primary). |
| Behind the card | Two depth edges (no content). They rise as the card leaves. |
| Under the card | Hint on the first card only: "Swipe left to clear, right to keep for tomorrow". On screens 760pt and taller, **Up next**: the rest of the queue as rows in one card with a brass hairline, each with the same seat and facts as a list row (1 Jan 2027, round 2). |
| Bottom bar | **Keep until tomorrow** (brass) and "4 more after this". |
| Swipe left | Clear = mark read. Past 110px, or past 40px at more than 650 px/s. The card washes green and shows "Mark read" once armed. |
| Swipe right | Keep until tomorrow, same thresholds, gold wash, "Until tomorrow". |
| More, or tap the card | The card grows into the **full view** (§3a). |
| End | Ring of segments (green read, gold kept) with a check; "All clear" or "Done for now"; "3 marked read · 2 kept until tomorrow"; **Back to the list**. |

### 3a. Full view (More)

The card grows down in place: its top and sides stay put and the bottom edge
extends to fit the content, up to 12pt above the sheet's bottom, after which the
body scrolls. The rest of the sheet dims behind it (scrim 32% light, 50% dark).

| Part | Copy / behaviour |
| ------ | ------------------ |
| Grabber + header | 36×5 grabber; avatar 44, sender, "Kind · 9 min ago"; close button (32pt circle, 44pt hit area, label "Close"). |
| Body | Team label if another team; headline; the kind's full preview module (§11: date block, RSVP bar, stats, trend line, score); the body text where it adds something the module doesn't already say. |
| Footer | Primary button full width (the kind's word). Under it, side by side: **Mark read** and **Tomorrow** (keep until tomorrow). |
| Close | Close button, tap the dimmed area, Esc, or drag down. The drag follows the finger from the grabber or header, or from the body once it is scrolled to the top; release past 120pt or with a downward throw closes, otherwise it springs back. Closing shrinks it back into the card. |
| Acting | Mark read or Tomorrow: the view shrinks into the card, then the card leaves as if swiped. The primary button opens the item (below). |
| Focus | Moves to Close on open; returns to More on close. The full view is a modal dialog named "Sender. Headline". |

Rules:

- **Clear / Mark read** = the same write as today's swipe (`clearItems` →
  `writeRead`, Bell.tsx:383). Optimistic. The next card arrives at once; the
  server write runs after the card has left.
- **Primary button** = `openItem` as today (Bell.tsx:431): mark read, close the
  sheet, navigate. Other-team items switch team first; if the switch is refused
  the card stays and the refusal toast shows (as today, CH-1003). Accept and
  Approve open the right page for now; doing them from the card is later work.
- **Keep until tomorrow** snoozes the item until 6:00 AM local. It stays unread
  and still counts in the bell badge, leaves this run's queue and the next one,
  and shows in List under "Kept until tomorrow". At 6:00 AM it returns as a
  normal unread item. Opening it or marking it read clears the snooze. Storage:
  a `snoozed_until` time per notification; first build may keep it per device
  (localStorage keyed by `${source}:${id}`), a server column later. Toast: "Kept
  until tomorrow".
- New notifications that arrive during a run are not added to the queue. List
  shows them.
- A read failure puts the item back at the end of the queue and shows today's
  toast (CH-1004).
- Closing the sheet ends the run. Opening the bell again starts a new run if
  anything is waiting.
- Accessibility: swipe is never the only way. The full view carries Mark read
  and Tomorrow, the bottom bar carries Keep until tomorrow, and the card exposes
  "Mark read" and "Keep until tomorrow" as VoiceOver custom actions.
- Reduce Motion: no drag rotation, fly-out or grow; the next card and the full
  view cross-fade in 180ms.

## 4. Words per kind (one table, used by the briefing line, the rows and the cards)

Kinds and icons are today's `NotificationCategoryId` and `CH_NOTIFICATION_KIND`.
Label = the Settings name (`DELIVERY_NOTIFICATION_GROUPS`), used in the bell and
in Settings alike (decided Dec 13), with one fix: the `pipeline` group is
relabelled "Team updates" in Settings too, because its rows are team invites and
join requests, not recruiting.

| Kind id | Label | Briefing word (1 / many) | Button word | Notes |
| --------- | ------- | -------------------------- | ------------- | ------- |
| messages | Messages | message / messages | Reply | Opens the thread at `action_url`. |
| events | Events & reminders | event update / event updates | Open event | Calendar rows land here too. |
| announcements | Announcements | announcement / announcements | Read it | |
| tasks | Tasks | task / tasks | Open task | |
| coachhelm | CoachHelm AI | CoachHelm update / CoachHelm updates | Open | Verdict rows go to the dev tab (as today, model.ts:171). |
| pipeline | Team updates | team update / team updates | Review | Team invites, join requests, approvals and rejections (model.ts:134-140). Settings calls this "Recruiting updates", which is wrong for these rows; rename it there. |
| profile_views | Profile views | profile view / profile views | See profile | |

Buttons only open pages for now. Accept event, Approve join request and Mark
task done are later work (needs a server action and a stored action type).

Briefing line: counts in the order above, joined "A, B and C." Example: "2
messages, 1 event update, 1 CoachHelm update and 1 team update." With one kind:
"3 messages." Numbers are digits. Built by `briefingLine()`.

Kicker: "Newest " + long relative time of the newest unread ("just now", "9 min
ago", "2 hr ago", "3 days ago").

The older-calendar summary item (`calendar-older-summary`, model.ts:390) is
already read, so it only ever shows in Earlier, with no button word.

## 5. When items show and when they clear

- **Load:** first page of 30 as today (`getUnifiedNotifications`, FEED_LIMIT 30,
  CoachHelm slots reserved). The sheet refetches on open, as today.
- **Unread** = `read_at === null`. Unread items show in the briefing count, in
  New and in the focus queue.
- **Clears from New** (moves to Earlier, immediately, optimistic): opened,
  marked read by swipe, Mark read on a card, Mark all read. Moving rows use the
  kit `ListPresence` (remove scale 0.96 over quick; neighbours close over base).
- **Briefing card** disappears when unread reaches 0; the caught-up block takes
  its place.
- **Never cleared by the panel:** read items. They stay in Earlier until they
  age past the 30-item page.
- **Held updates** (players) are push-only holds; in-app rows are never held (as
  today, BellHeldRow.tsx:16).

## 6. Badge counting

- Unchanged source: `notificationsUnread + calendarNotifications` from
  `useNotificationBadges()`, 45s poll, refetch on visibility after 15s, calendar
  counted for 30 days (contexts/notification-badge-context.tsx).
- Display as today: hidden at 0, "99+" over 99; bell aria-label "Notifications,
  5 unread" / "Notifications".
- New: while the sheet is open, the bell badge and the briefing count follow the
  optimistic list, so marking one read drops both by 1 at once instead of
  waiting for the refetch. The polled count wins at the next poll.
- The briefing count is the listed unread; when the badge count is higher, the
  older-unread note explains it (§2).
- Badge arrival or change: no bounce, no count-up (kit rule). The number swaps
  in place.

## 7. Other-team items

As today (`notification-team.ts`): the row and the card show the team name;
opening switches team first, toast "Switched to Guilford College". Refused:
toast "Couldn't switch to Guilford College" with today's reason copy, and the
item stays unread.

## 8. Colour and type (light / dark), with contrast

| Use | Light | Dark | Ratio |
| ----- | ------- | ------ | ------- |
| Sheet ground | #f0ebde | #191d1a | |
| Card | #fffdf8 (`--ch-card-bg`) | #232825 | |
| Title ink on card | #16150f | #f6f3ec | 17.9 / 14.6 |
| Body ink on card | #3b3832 | #d6d1c6 | 11.49 / 9.84 |
| Briefing card | #14512f (= `--ch-menu-hero-bg` proposal) | #14512f | ivory #f6f1e4 on it 8.28 |
| Briefing kicker | #ecd9a6 on #14512f | same | 8.0 |
| Go through button | #2b2108 on #ecd9a6 | same | 11.36 |
| Primary card button | #14512f bg, ivory text | #a9e2bf bg, #0d2b1b text | 8.28 / 10.39 |
| Mark read button | #14512f on #e6efe7 | #a9e2bf on rgba(124,199,155,.16) over card | 7.95 / 10.21 |
| Keep until tomorrow | #6b4e15 on ground #f0ebde | #e3c27c on #191d1a | 7.58 on card, 7.0 on ground / 9.96 |
| Swipe Mark read reveal | ivory on #14512f | same | 8.28 |
| Progress fill | #14512f on #e6efe7 track | #a9e2bf | non-text |

Type: Instrument Sans as the rest of Clubhouse. Card title 26/31 700; row title
15/20 600; body 14/19 or 17/24.

## 9. Accessibility

- Sheet: `role="dialog"`, `aria-modal`, label "Notifications"; focus trap; focus
  returns to the bell on close.
- Briefing card: one button, label "5 unread. Go through them one at a time".
- Focus view: on entry, focus moves to the card title; the "2 of 5" counter is a
  polite live region; after each handled card focus moves to the next card's
  title; at the end, to "Back to the list".
- Every swipe has a button twin (Mark read, Keep until tomorrow), so nothing
  needs a gesture.
- All targets at least 44 x 44 pt.

## 10. Settings

Every kind that shows in the bell gets an on/off switch in Settings (decided Dec
13). Team updates and Profile views, which are email-only in Settings today, get
in-app and push switches too. Turning a kind off hides its new rows from the
bell; existing rows stay.

## 11. Card anatomy per kind (Dec 13 craft pass)

Every row and every focus card has the same frame, so the eye learns it once:

| Slot | Row (list) | Focus card |
| ------ | ----------- | ----------- |
| Who | 36px avatar: initials on a dark hue for a person, or the kind tile (kind colours, §8) for a system sender. 16px kind badge on the avatar's corner for people only. | 44px avatar, same rules |
| Line 1 | Sender name, 15/20 semibold, then relative time right-aligned in tabular numerals | Kind label + sender, 13/16 `ink-2`; time right |
| Line 2 | Headline, 15/20 | Headline, 20/26 semibold, up to 3 lines |
| Line 3 | One meta line from the preview (`metaLine()` in components/bell-preview.ts), 13/18 `ink-2` | The kind's preview module (below) |
| Action | Kind button word, quiet pill, 44pt hit area | Primary button with the kind's word + quiet secondary |

Preview modules on the focus card (all in `components/BellCards.tsx`):

| Kind | Module |
| ------ | -------- |
| Message | Thread name, then the excerpt as a quote: 15/22 on a sunken surface, hairline, no left bar. |
| Event | Date block (weekday 11/13 caps, day 28/30 tabular) beside the event title, time and place. A time change shows old time struck through → new time. Optional RSVP bar (going / maybe / no / no reply as segments with counts) and a reply note. |
| Join request | Three stats in a row: class of, handicap, scoring average (20/24 tabular), school under. |
| CoachHelm stat | Label, old → new value with the delta (red ink when worse, green when better), sparkline over the span. |
| Round score | Event name, score 34/38 tabular with to-par, vs average, then three small stats. |
| Form | Due date and a status chip (warning tone when at risk). |
| Announcement | "6 of 14 acknowledged" with a thin progress bar. |
| Profile view | What was viewed and how often. |
| Anything without data | Body text, two lines. Never an empty module. |

Type scale for the whole panel: 34, 20, 15, 13 (11 only for the date block
weekday). Numbers use `font-variant-numeric: tabular-nums`. Spacing on a 4/8
grid; card padding 16; hairlines `1px` at 8% ink; cards use the two-layer shadow
in bell-cards.css; pressed state scales to .98 at `--ch-dur-press`.

### Data contract (server work, needed before the modules show)

Today `UnifiedNotificationItem` carries only title and body
(unified-notifications-model.ts). Each preview needs these keys in the
notification's `data` JSON, written when the notification is created.
`previewFor()` falls back to `{ t: 'plain' }` whenever a key is missing, so this
can ship kind by kind.

| Kind | Keys |
| ------ | ------ |
| All with a person | `sender_id`, `sender_name` (avatar) |
| messages | `thread_name`, `excerpt` (first 140 chars, server-trimmed) |
| events | `starts_at` (ISO), `event_title`, `location`, `time_label`, optional `previous_time_label`, `reply_note`, `status_label`; RSVP counts come from the event row at read time, not the notification |
| pipeline (join) | `grad_year`, `handicap`, `scoring_avg`, `school` |
| tasks (form) | `due_label`, `status_label`, `overdue_risk` |
| announcements | `acknowledged`, `recipients` (read live, not frozen) |
| coachhelm | `preview`: a `stat` or `score` object as typed in bell-preview.ts |
| profile_views | `viewed_what`, `count_label` |

Privacy: a handicap and scoring average already show on the player's recruiting
profile to coaches; nothing here adds data a recipient can't already open.

### Focus layout on tall phones (Dec 13)

The card sits at the top under the progress segments, sized to its content. The
room below it holds **Up next**: the rest of the queue as rows in one card with
a brass hairline (see "Row"), with a 28px fade at the bottom edge. The keep row
stays pinned at the bottom and now says "4 more after this". When the screen is
shorter than 760pt, Up next is hidden and the card and keep row keep their room.
Up next rows are a preview, not buttons; tapping through stays one card at a
time.

### Settings rename (coordinator call, Dec 13)

The bell calls the pipeline kind **Team updates**, because it holds team invites
and join requests (unified-notifications-model.ts:134-140). Settings labels the
same kind "Recruiting updates", "Pipeline and recruiting activity". Rename the
Settings label to "Team updates" with the description "Invites and requests to
join your team" when this ships, so both places use one name.
