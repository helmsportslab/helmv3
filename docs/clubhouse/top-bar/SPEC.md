# Top bar: content and behaviour spec

Desktop is 820px and up (sidebar showing). iPhone is below 820px. Exact copy for
every glass state lives in
`prototype/img6/panels.js` (the functions `search()` and `bell()`); this file
says what each piece is for and the
rules behind it.

## 1. Desktop at rest: Team switcher (option 2)

| Piece | What it is | Rule |
| --- | --- | --- |
| Team switcher | Top of the sidebar, in the brand slot. Brass Glyph 30px, team name (15px, 600), school (12px, 70% ivory), up-down chevron. 52px tall, full sidebar width. | Opens the existing team switch (today in the Team group head, `teamSwitch` in `Sidebar.tsx`). A coach with one team still sees it, without the chevron, so the logo and the team always sit together. |
| Folded rail | Glyph alone, centred | Name shows in the rail tooltip, like the other rail items. |
| Sidebar toggle | First thing in the top bar, then a hairline | Unchanged action. |
| Breadcrumbs | After the hairline. The first crumb reads the team name ("Varsity"), not "Team". | Last crumb is full ink, never faded. |
| Search field | Centred on the canvas column, "Search or ask CoachHelm", ⌘K key cap on the right | Click or ⌘K opens the glass search (section 3). It is a field, not a pill copied from the phone. |
| Actions | Bell, then settings, at the right | Bell opens the glass notifications (section 4). |
| Not added | Back and forward buttons | Dropped from round 5 option 1; the browser and the crumbs already do this. |

## 2. iPhone at rest: Two groups

Tab roots only (`data-phone='root'` and `'start'`). Pushed screens keep their
back button.

| Group | Contents, left to right | Rule |
| --- | --- | --- |
| Lead group (left) | Section-menu button, brass Glyph | One 44px-tall capsule, hairline divider between the two. The Glyph opens the section menu too, so the whole group is one big target. |
| Title | Page title, between the groups | As today. |
| Trail group (right) | Search (a coach), CoachHelm, Bell | One capsule, same build. Search leaves the bar under 390px and beside a page's own action; the section menu's first row opens it everywhere. The Bell's badge sits on the Bell, inside the group. |
| Page action | e.g. Roster's invite button | Stays outside the groups, at its own place, so the groups always mean the same thing on every screen. |

Each button is at least 44 x 44pt. The tabs, the section menu and its motion are
unchanged.

## 3. Glass search (desktop)

A tablet gets the same panel with no key caps. A coach's phone gets the same
search as a full sheet (SET-C32, `changes/2026-12-23-phone-search.md`).

Opened by the field or ⌘K. 640px wide, top of the panel 14px under the top
bar, centred on the canvas column (not the window), so it lines up with the
field it came from.

| State | When | What shows |
| --- | --- | --- |
| Open | Nothing typed | Jump to: four tiles (Roster, Calendar, Stats, Messages) with their G-key shortcut caps. Recent: last five things opened. Ask CoachHelm: one suggested question. |
| Typing | 1 to 2 letters | People and Pages narrow as each letter lands; matched letters marked in soft brass. First row selected. |
| Results | A match | Top hit card for the best match (for a player: name, class and town, Avg, SG a round, Handicap, a Last 5 line, and Open profile / Message buttons), then Rounds, then Ask CoachHelm with the query. |
| No match | Nothing found | "Check the spelling, or ask CoachHelm about it." with Ask about "…" as the selected row. Never an empty panel. |
| Loading | A slow source (rounds, events) | Rows found so far show; the slow group shows a small spinner and two skeleton rows. The field never blocks. |

Footer: "↑↓ to move, ↵ to open, Tab ask CoachHelm". Esc closes. Enter opens the
selected row. Tab sends the query to
CoachHelm. The selected row is one calm fill with a hairline, no colour flash.

## 4. Glass notifications (desktop)

Opened by the Bell. 420px wide, its top-right under the Bell; the Bell itself
stays sharp above the blur as a glass
button with its badge, so the person sees what they clicked.

Same model as the phone Bell (one at a time, the queue built on 2026-12-12):

| State | What shows |
| --- | --- |
| One at a time (default) | Header "Notifications", unread count, a switch One at a time / All. Progress ticks (green cleared, brass kept). One card, two cards' edges behind it. CoachHelm insights come first with their numbers; messages show the quote as the headline. Buttons: the card's main action, More, Clear and Tomorrow. Keys: ← clears the card (marks it read), → keeps it until tomorrow, Space shows More, Enter opens the card's item. (The prototype's Enter clears for now; the build should open, as the key hint says.) |
| More | The card grows to its full text in place; the next-up list hides so nothing repeats. |
| All | The list: New, then Earlier, with Mark all read. |
| Done for now | The end of the queue: what was cleared and kept ("3 marked read · 2 kept until tomorrow"), then Up next on the calendar. |
| Loading | Skeleton card in the same place. |
| Nothing new | "You're all caught up" and what shows up here. Badge on the Bell shows nothing. |

## 5. The glass itself

- The app behind is blurred 18px, saturated 1.08 and scaled 1.015, then dimmed
  with a 24% green scrim (44% black in
  dark). Done by adding `.chg-blurred` to the app root, so it works where
  `backdrop-filter` does not paint.
  `backdrop-filter` on the panel is kept as an enhancement.
- The panel is about 80% opaque warm white (dark: 80% deep green-grey), radius
  20, a 0.5px rim, a 1px light top
  edge and two soft shadows. No gradient sheen, no moving highlight.
- Only one overlay at a time. Opening search closes the Bell and the other way
  round.
- Clicking the blurred page closes the panel and does nothing else (the click
  does not reach the page).

## 6. Contrast

Measured against the worst case, the panel over the dark green frame (light
glass resolves to about #d5dad1, dark to
about #19211c). Ordinary page backgrounds are lighter in light mode and give
more.

| Pair | Ratio |
| --- | --- |
| Light: main text #16231a | 11.5 : 1 |
| Light: secondary #3b4840 | 6.8 : 1 |
| Light: meta #545f57 | 4.7 : 1 |
| Light: links #1f6b40 | 4.6 : 1 (was 3.7 with #2f7a4e, changed) |
| Dark: main text #f2eee3 | 14.2 : 1 |
| Dark: secondary #cdc8ba | 9.9 : 1 |
| Dark: meta #aaa598 | 6.7 : 1 |
| Cream on the green button, light #0b3a25 | 11.4 : 1 |
| Cream on the green button, dark #276842 | 6.0 : 1 (was 4.7 with #2f7a4e, changed) |
| Brass Glyph on the frame green | 6.6 : 1 |

All pass WCAG AA. Meta text is under the 7:1 phone body stretch goal, which
applies to phone body text, not desktop
meta lines.

## 7. Search, more detail (1 Jan 2027)

Where this section and section 3 differ, this section wins.

- **Jump to**: each tile says the phone menu's figure for its section
  (`11 players`, `30-day avg 78.7`), from the same read,
  asked for as the search opens.
- **Start**: the role's own actions, before anything is typed.
- **Next event**: on every screen, with the week and how many are going. On a
  desktop it stands below
  the starts and on a phone last of all, so its read landing never moves what
  the keyboard or a thumb reaches first.
- **Top hit** (a coach's player): the average of their last ten 18-hole rounds
  (or as many as there
  are, and it says how many), the line behind it and the last round, read for
  that one player once they have
  been the match for 180 ms (`data/palette-figures.ts`). The list itself stays
  names and ids (decision 16). The server takes
  the team from the session and answers only for an active player on it.
- **Switch team**: the current team says its size and its 30-day average, named
  so because Home's own is the last ten rounds.
