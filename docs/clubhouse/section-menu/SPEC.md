# Section menu: content and behaviour spec

Phone only (below 820px, where `TopBar` is the phone top bar). Desktop keeps the
sidebar and is not changed.

## 1. Anatomy, top to bottom

| # | Piece | What it is for |
| --- | ------- | ---------------- |
| 1 | **Top bar** (existing) | Gains the menu button on the left. Logo disc, page title, CoachHelm button and Bell stay where they are. |
| 2 | **Up next card** | The one thing on the calendar that the person has to be at next. The view's single feature (green) card. |
| 3 | **Four big tiles** (2 x 2) | The four sections whose state changes daily and that the person opens most. Each shows a figure and one live line. |
| 4 | **List** | Every other section the role has, one row each, with a badge, a dot or a short time where something waits. |
| 5 | **More** row | Folds away the rarely used rows so the list stays short. |
| 6 | **Dock** (existing `ThumbDock` slot) | The screen's one primary action, Search and Account. |

As built, Search is a field shaped button above Up next, for a coach (SET-C32).

## 2. Tiles vs list: the rule

A section is a **tile** when all three hold: (a) it has a number or a time that
changes at least daily, (b) that number answers "do I need to go there?" without
opening it, and (c) it is in the person's top four by use. Everything else is a
**row**. A tile without a live line is a failure; if a tile's data fails to
read, it falls back to a calm line (below), never an empty space.

Why four: two rows of two fit above the fold on a 390pt-wide phone beside the Up
next card and still leave the first two list rows visible, so the person sees
that the list exists. Six tiles pushed the list off screen in the prototype and
read as a dashboard, not a menu.

| Role | Tiles (in order) | List rows (in order) | Behind "More" |
| ---- | ---------------- | -------------------- | ------------- |
| Coach | CoachHelm, Calendar, Roster, Stats | Messages, Practice, Team Hub, Rounds | Qualifiers, Tournaments, Recruiting, Settings |
| Player | CoachHelm, Calendar, Rounds, Team Hub | Messages, Practice, Roster, My stats | Qualifiers, Tournaments, Classes, Settings |

Home is not a tile or a row: the logo disc and the Home tab already go there.
Settings stays in the account sheet as today and also sits last behind More.

A row with something waiting (badge, dot, or a time today) is never folded
behind More: it moves up into the visible list for as long as it waits, below
the always-visible rows. More shows the count of rows it folds ("More 3").

## 3. Copy, piece by piece

Sentence case everywhere. Numbers use tabular figures (`.ch-num`). No
exclamation marks. Every line is one line; anything longer truncates with an
ellipsis at the card's edge, never wraps.

### 3.1 Up next card

| Slot | Example (coach) | Example (player) | Rule |
| ------ | ----------------- | ------------------ | ------ |
| Eyebrow | `Today · Wed 14 Oct` | `Today · Wed 14 Oct` | `Today`, `Tomorrow`, or the weekday, then the date in the team's time zone (`shell.timezone`). |
| Countdown pill | `in 4:59` | (hidden) | Shows only when the event starts within 60 minutes: `in m:ss` under 10 min, `in 42 min` otherwise. At start it reads `Now` for the event's length, then the card moves to the next event. An all-day event has no countdown; a trip counts down to its saved departure and stays until its last day ends. |
| Kind | `Up next · Practice` | `Up next · Qualifier` | The event's type label from Calendar (Practice, Qualifier, Tournament round, Team meeting, Travel, Class). |
| Title | `Short-game block` | `Pinehurst No. 2` | The event's title as written. 1 line, ellipsis. |
| Status chip (player) | | `Accepted` | The player's own RSVP: `Accepted`, `Not answered`, `Declined`. Not answered uses the attention tone. |
| Meta line 1 | `3:30 – 5:00 PM` | `Fri · 8:42 AM tee time` | Time range; for a tournament or qualifier round, the tee time; for an all-day event or a trip, Calendar's label for its days (`All day`, `Fri 16 – Sun 18 Oct`), never a midnight time. |
| Meta line 2 | `Practice green` | `Bus leaves 6:15 AM` | Place; for an away event with a trip, the trip's first leg time instead. |
| Waiting chips | `1 join request`, `3 not accepted`, `+2` | `2 to accept`, `1 to acknowledge`, `+1` | Up to two chips, then `+N`. Coach: pending join requests, players who have not answered this event. Player: invites to accept, announcements to acknowledge. Tapping a chip opens the place where it is handled. |

**Empty:** nothing on the calendar in the next 7 days: eyebrow `Today · <date>`,
kind `Up next`, title `Nothing on the calendar this week`, meta line `Add an
event` (coach) or none (player). No chips, no pill. **Read failed:** keep the
last shown event if it has not ended; otherwise title `Calendar couldn't load`,
no chips. Never show a skeleton inside the open menu after the first open: the
menu holds its last good state.

### 3.2 Big tiles

Each tile: a 34pt forest well with the section's glyph, the section's label, one
**figure** (large), and one **live line** (small). `hot` marks a live line that
asks for action (green ink, bold).

| Tile | Role | Figure | Live line | Hot when | Data source today | Fallback (no data / read failed) |
| ------ | ------ | -------- | ----------- | ---------- | ------------------- | ---------------------------------- |
| CoachHelm | coach | `1 new` (count of unread insights) | `Insight about Eli` (title of newest unread) | any unread | CoachHelm insights feed (the `coachhelm` category in `shell/notification-stacks.ts`) | Figure `Ask`, line `about your team`; without Ask, `0 new`, `All caught up` (`—`, `Reads on your team` when the read failed) |
| CoachHelm | player | `Ask` | `about your rounds` | never | static; `shell.askAvailable` false promotes My stats to the tile (`+2.1`, `To par on average`; `—`, `Your trends`) and moves CoachHelm to the first row | — |
| Calendar | both | next day with something, `Fri`, or a time today `3:30 PM` | the event's title `Pinehurst qualifier` | event within 24 h that needs an RSVP | Calendar events (the same read as Up next) | Figure `—`, line `Nothing this week` |
| Roster | coach | `8 players` | `1 request to join` | `shell.pendingJoinRequests > 0` | `data/shell.ts` `pendingJoinRequests` (already read with the page) | line `Everyone's in` when 0; `—` figure if null |
| Stats | coach | team scoring average `73.4` | `Team average · −2.7` (to par, last 30 days) | never | Stats page's team average | Figure `—`, line `No rounds yet` |
| Rounds | player | `74.2` | `Your average · −2.8` | never; a round in progress overrides: figure `Hole 7`, line `Resume round`, hot | Rounds; `shell.roundInProgress` for the override | `No rounds yet` |
| Team Hub | player | `1` (count) with unit `post` / `posts` | `From Coach Maya` (newest unread's author) | count > 0 | `badgeCount(hub)`: announcements + tasks + travel + overdue tasks | Figure `0`, line `All caught up` |

Numeric figures count up as the menu opens, and roll to a new value when it
changes while the menu is open (MOTION.md, "figure count-up on open" and "figure
change"). Under Reduce Motion they are drawn at once.

### 3.3 List rows

Row: 30pt pale-green well with glyph, label (17pt), and a trailing slot that
holds **one** of: a badge (count), a dot (something new, no count), a short time
(`Today`, `Fri`, `3:30 PM`) in the "when" ink, or nothing. Then a chevron.

| Row | Trailing slot rule |
| ----- | -------------------- |
| Messages | Badge: `badgeCount(messages)` (unread threads). |
| Practice | Time: `Today` when a practice block is on today's calendar, else nothing. |
| Team Hub (coach) | Badge: `badgeCount(hub)` = coach's overdue tasks. |
| Rounds (coach) | Dot when a player posted a round since the coach last opened Rounds; else nothing. |
| Roster (player) | Nothing. |
| My stats (player) | Nothing. |
| Qualifiers | Time: the next qualifier's day (`Fri`) when within 7 days. |
| Tournaments | Time: next round day when within 7 days. |
| Recruiting | Badge: new prospect replies, if that read exists; else nothing (open decision). |
| Classes | Time: next class today. |

## 4. Badges and dots

| Rule | Value |
| ------ | ------- |
| What counts | Only things the person has to act on or has not seen: unread threads, pending join requests, unread hub items, overdue tasks, unread CoachHelm insights. Never totals (players on a roster, rounds played). |
| Where | The Bell keeps the all-feed count. The menu button shows a **dot**, not a number, when any row or tile inside is badged, so the person knows the menu holds something. |
| Max digits | Two. `99+` above 99 (matches `Bell.tsx`). |
| Shape | Pill, min 20pt wide, 20pt high, `--ch-type-12-strong`, tabular. Forest fill with ivory ink (7.28:1); dark theme accent fill with deep-green ink (8.04:1). |
| Clears | When the person opens the place it counts (the existing `NotificationBadgeProvider` rule). A failed read keeps the last value (CH-1212, `badge-count.ts`), never drops to zero. |
| Arrival | A badge that appears or grows while the menu is open pops in once (MOTION.md). One already there on open draws with the first frame. |
| Dot | 8pt, forest (dark: accent ink). Used where "new" has no meaningful count. |
| Screen reader | The row's accessible name carries the count in words: "Messages, 3 unread". The visual badge is `decorative`. |

## 5. Interaction

| Element | Tap | Long press | Other |
| --------- | ----- | ----------- | ------- |
| Menu button | Opens; the three lines become an X. Tap X closes. | — | `aria-expanded`, `aria-controls`. Menu also closes on Escape, on route change, on tap on the dimmed page edge. |
| Up next card | Opens the event in Calendar. | — | Chips open their own targets. |
| Tile | Opens the section (below). The section already open scrolls to its top, or pops its pushed screens (CH-1907). | — | Pressed: the shell press (`lib/press.ts`, scale 0.97 and a wash), no glow. |
| Row | As a tile. | — | Pressed: row tint. |
| More | Expands the folded rows in place; label becomes `Less`. | — | State is remembered for the session (`shell-memory.ts`). |
| Panel | Swipe left from anywhere in it closes (thresholds in MOTION.md). | — | Focus moves to the first tile on open and back to the menu button on close. |

Choosing a section (built 13 Dec 2026, when the menu became the phone's only
switcher and the strip was retired; `shell/SectionMenu.tsx`): another section
ticks the selection haptic, shows as the one switching to at once
(`section-switch.tsx`), closes the menu, and navigates a frame later with Next's
scroll off, so RouteFrame puts the section back where it was left (NA-3,
`lib/section-scroll.ts`). A modified click is left to the link. Tiles and rows
carry `data-ch-section` and the menu's root lists every section of the role in
`data-ch-roots` (`lib/section-links.ts`), which the navigation classifier reads,
so a switch swaps at once rather than pushing. The menu, mounted at every width,
keeps the sections warm as the strip did (`usePrefetchTabs`,
`useIdleRowsAhead`), and no link to the page on screen is prefetched (MAC-12).

## 6. Colour pairs used (WCAG ratio)

| Text / fill | Background | Ratio | Where |
| ------------- | ----------- | ------- | ------- |
| `--ch-text-primary` #1c1b18 | card #faf7ef | 16.1 | Labels, figures |
| `--ch-text-tertiary` #46433d | card | 9.2 | Live lines |
| `--ch-accent-ink` #155a39 | card | 7.7 | Hot live lines, row glyphs |
| proposed `--ch-menu-when-ink` #644813 | card | 7.9 | Time tails (`Today`, `Fri`) |
| `--ch-feature-ink` #f4f1e8 | `--ch-green-600` | 7.3 | Up next text |
| `--ch-on-champagne-ink` #141412 | `--ch-champagne-300` | 11.7 | Countdown pill |
| ivory #f4f1e8 | badge `--ch-green-600` | 7.3 | Badge |
| dark: #f1ecdf | dark card #212722 | 12.9 | Labels |
| dark: #c4bdad | dark card | 8.2 | Live lines |
| dark: `--ch-accent-ink` #7cc79b | dark card | 7.6 | Hot lines |
| dark: #f1ecdf | dark hero #1b4a31 | 8.6 | Up next text |
| dark: #0c2618 | badge #7cc79b | 8.0 | Badge |

The prototype's brass label "TODAY" on the green card measured 5.2:1, under the
7:1 phone body target, so the spec moves champagne to the pill only and sets the
eyebrow in feature ink.

## 7. More detail (1 Jan 2027)

Where this section and the tables above differ, this section wins.

- **Up next**: Home's seven days under the event, today in brass, a dot per
  event and a mark for a tournament, qualifier or
  trip. A coach also reads how many are going, as a brass ring around the icon
  and in words (`6 of 11 going`).
- **Calendar tile**: how many days left this week have something on
  (`2 event days`), with the week's competition, or the day
  after today's (`Then Fri`, `Nothing after Sat`). Days, because the read Home
  and the menu share counts by day.
- **Stats (coach), My stats and Rounds (player)**: the average carries a line of
  the newest eight round days, over the same
  rounds. When My stats and Rounds stand side by side, My stats is the average
  and Rounds is the last round
  (`74 +2`, `Dec 31 · Pine Hills`), so no figure is told twice.
- **Roster tile**: two faces when nobody is waiting to join.
- **Account row, sheet and menu**: the person's coin; the sheet opens on a green
  card with up to three of the tiles' figures,
  each a link to its page (`shell/AccountCard.tsx`). The desktop's account menu
  stands the same card over its rows as a
  picture (`Menu head`): nothing in it is pressed, and its reads start as the
  pointer or focus reaches the key.
- **Brass** is the shared parts' (`ui/Brass.tsx`, `styles/brass.css`): seats,
  the chosen day, figures on green, the line.
- The reads are `data/section-menu-reads.ts`; the marks are
  `shell/menu-marks.tsx`, shared with the search.
