# Clubhouse audit, 10 Dec 2026: readable first

> **Status, checked 2026-12-12 against `main` `b0a82e2`:** done. The fixes
> shipped in #2827, #2831, #2832 and #2834 and are in production (`7aeac92`).
> Two items below written as deferred have since shipped: the Segmented swap
> for the control families (S6, "sections-segmented" change note) and the ghost
> button's ink (`.ch-btn--ghost` is `--ch-green-700`, `ui.css:193-197`;
> 7.27 to 9.61:1). Still open: findings 10, 11, 14 (partly), 16 (partly), 25,
> 26, 27, 28 and DB2/DB3. The "after" scorecard the summary points to was never
> committed. Tier D (real iPhone) and Sentry were not covered. Each open item is
> a GitHub issue listed in [ORIENTATION.md](ORIENTATION.md) "Known issues".

This is the overnight audit and polish of GolfHelm's Clubhouse, coach and
player, on phone (402, iPhone 17 Pro) and desktop (1440). It follows the owner's
direction of 9 Dec 2026: readable first, feels like butter, looks premium. The
direction is recorded in
[`docs/design/taste-memory.md`](../design/taste-memory.md).

- **Code:** branch `agent/golfhelm-ultra-polish` from `main` 2c04b7bdf.
- **Server:** local `next dev` against staging (`ybmwektreyrwjscxlogv`).
- **Accounts:** Demo University Golf accounts minted by
  `scripts/clubhouse/audit/session.mjs`.
- **Evidence:** screenshots, traces, logs and raw measurements stay outside git,
  in `~/helm-audit-runs/2026-12-10-golfhelm-ultra-polish/`. Paths below are
  relative to it.

Each finding carries a tier, the instrument that measured it:

- **C**: Chromium
- **W**: Playwright WebKit
- **S**: Safari or the iOS Simulator
- **D**: a real iPhone. No device was cabled this run, so nothing here is tier
  D, and nothing is called smooth.

## Scorecard (before)

The scores are a cold read by the `clubhouse-design-reviewer` agent from stills,
0–5 per category, averaged over the categories stills can show. Interaction
states, motion and performance feel are N/A from stills.

The scores are provisional: emulated browsers, not a device.

The full tables are in `evidence/scores-before-*.md`. The after column is filled
per tab as each tab lands (see "Polish log").

| Tab | Coach phone (W) | Coach desk (C) | Player phone (W) | Player desk (C) |
| --- | --- | --- | --- | --- |
| Home | 2.9 | 3.4 | 3.45 (held) | 3.40 (held) |
| Stats | 3.6 | 3.5 | 3.00 | 2.90 |
| Rounds | 3.3 | 3.8 | 3.64 | not captured |
| CoachHelm | 3.0 | 2.7 | 2.91 | 3.20 |
| Calendar | 3.1 | 3.7 | 2.55 | 2.60 |
| Practice | 3.0 | 3.1 | 2.91 | not captured |
| Team Hub | 2.7 | 3.0 | 2.64 | not captured |
| Roster | 3.1 | 3.5 | 3.36 | not captured |
| Messages | 3.4 | 3.6 | 2.82 | not captured |
| Qualifiers | 3.0 | 2.8 | 2.64 | 2.90 |
| Tournaments | 2.9 | 3.2 | 2.45 | not captured |
| Recruiting / Classes | 3.2 | 2.9 | 3.73 (Classes) | 3.70 (Classes) |
| Settings | 2.8 | 3.6 | 2.73 | 3.30 |

"Not captured" means the sweep's capture failed when `next dev` restarted under
memory pressure (see "Method and limits").

## Contrast on the paint (measured)

The text that stays on the page paint was measured at five times of day (dawn
07:35, noon 12:10, golden 16:20, dusk 17:05, night 21:00 ET). Each run was taken
in light and dark, at rest and scrolled, and with `prefers-contrast: more`. The
clock was held with Playwright's `page.clock` on the live signed-in pages; the
sun reads `Date.now()`. Tool: `tools/tod-contrast.mjs`. Data:
`before/tod/tod-*.json`.

| Text on the paint | Where | Worst WCAG (light) | Floor | Target |
| --- | --- | --- | --- | --- |
| Date line, 13 px (`.ch-hm-hero__date`) | Coach Home phone | 6.45 | 4.5 | 7 |
| A named player in the brief (`.ch-hm-brief__who`) | Coach Home phone | 6.91 | 4.5 | 7 |
| Brief sentence (`.ch-hm-hero__brief`) | Coach Home phone | 9.68 | 4.5 | 7 |
| Greeting, 34 px | Coach Home phone | 7.95 | 3 | — |
| Section titles (`.ch-shs-sech`) | Stats phone | 14.15 | 3 | — |
| Team line "Demo University Golf · 2026–27" (eyebrow ink) | Team Hub, Tournaments, Rounds phone | 6.42–6.48 | 4.5 | 7 |
| "7 / tasks overdue" (KPI strip) | Team Hub phone | 5.95–6.00 | 4.5 | 7 |
| "Recruiting" large title, mid-collapse at scroll 400 | Recruiting phone | 2.86 (dark 3.97) | 3 | — |
| Selected day "T 10" | Calendar phone (dark) | 5.20 | 4.5 | 7 |

Coach phone, light: 65 runs on the paint over dawn and noon. 16 are under 7:1
(5.95–6.95, mostly the eyebrow ink). Two are under 4.5: a covered run
(`notPainted`) and the Recruiting title mid-collapse. Dark at night: 158 runs on
the paint. 6 are under 7:1 and 1 is under its floor, the same Recruiting title
(3.97, a large run, passes 3:1). Increase Contrast changed none of the dark
numbers. The two desktop sets and the player phone were measured at golden hour
(light), the paint's warmest point.

- **What the pass found.** Nothing on the paint fails its floor. The light paint
  barely moves with the sun: the Home date reads 6.47 at dawn and 6.45 at night.
  Two things miss the 7:1 phone target, both on Home.
  - The date line, in `--ch-ledger-eyebrow` `#5f5230`, which computes to 5.84 at
    the paint's warmest point.
  - The brief's link.
- **What the sweeps found.** The readability problem is the amount of text left
  on the paint, not the ink of any one run. Several of the reviewer's findings
  and the sweeps' contrast rows point the same way.
  - **Law 1 breaks.** Section heads, KPI strips, empty states, rails and notes
    sit on the canvas, often in secondary or tertiary ink.
- **Real contrast failures, all off the paint:**

  | Text | Where | Ratio |
  | --- | --- | --- |
  | Zero counts | Team Hub | 1.65–2.0 |
  | Clamp-faded post body | Team Hub | 2.98 |
  | Identity meta | Team Hub | 3.72 |
  | Board coins | CoachHelm | 2.29–4.45 |
  | Plates in dark | Qualifiers | 1.16–1.95 |

## Contrast on the paint (after)

Same tool, same clock and the same sets as the before pass. Data:
`after/tod/tod-*.json`. The comparison script is `tools/compare-tod.mjs`, with
probe artifacts removed: text under the dev pill, the frosted bar, and
`notPainted`.

| Set | Runs on the paint | Runs on the paint under 7:1 | Worst run on the paint |
| --- | --- | --- | --- |
| Coach phone, light (dawn, noon; W) | 176 → 76 | 40 → 8 | 2.86 → 6.63 |
| Coach phone, dark (night; W) | 115 → 42 | 5 → 0 | 3.97 → 7.57 |
| Player phone, light (golden; W) | 50 → 62 † | 8 → 2 | 6.24 → 6.69 |
| Coach desk, light (golden; C) | 122 → 78 | 19 → 5 | 5.20 → 6.54 |
| Player desk, light (golden; C) | 66 → 107 † | 13 → 4 | 5.20 → 6.57 |

† The before pass measured player phone and both desks at scroll 0 only. The
after pass added scroll 400, so their run counts rise. The worst run and the
runs under 7:1 still compare.

- **Every run left under 7:1 is the same ink:** the ghost Button's green,
  6.5–6.9. The runs are "Today", "Roster limit", "Show 8 earlier days",
  "Insights and hours", "Filter", "Development" and Recruiting's sort. It is
  listed under Decisions.
- **Nothing on the paint is under its floor on any set.**
- **The under-floor rows left anywhere on a page are the same rows as before.**
  All are probe artifacts:
  - CoachHelm's SVG coins, measured against the card (they pass on their own
    fill).
  - Text under the dev pill: Settings' password line, a Messages bubble, and
    Recruiting's last row.
  - Text under the frosted bar at scroll 400.

## Findings (before), worst first

Severity follows the reviewer rubric (P0 blocks, P1 must fix, P2 should fix, P3
polish). "Rep" marks a defect that repeats across tabs; those are listed
together in the next section and fixed once in the owner that draws them.

| # | Sev | Tab | Finding | Where | Tier | Evidence |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | P0 | Recruiting desk | The whole workspace sits on the canvas: the pipeline head, the four stage counts, the table and the inspector have no surface. | `screens/recruiting/RecruitingDesktop.tsx:62` | C | `before/sweep-coach-desktop/shots/golf_dashboard_recruiting__*light.jpg` |
| 2 | P1 | Settings phone | The page's groups lose their cards on purpose (a Ledger override): rows, headings and notes sit on the canvas. | `styles/settings.css:1517-1545` over `:972-979` | W | `before/sweep-*-phone/shots/golf_dashboard_team__*` |
| 3 | P1 | Settings desk | The section rail sits on the canvas, with tertiary captions. | `styles/settings.css:28` | C | `before/sweep-coach-desktop/shots/golf_dashboard_settings__*light.jpg` |
| 4 | P1 | Roster desk | The "Handicap" header runs left over "Avg" ("Avg̶andicap"): its track is 40 px. | `styles/roster.css:3532` | C | `before/sweep-coach-desktop/shots/golf_dashboard_roster__*light.jpg` |
| 5 | P1 | Stats desk | The desk Ledger strips every section card (`.ch-st-card`, `.ch-yb`, `.ch-sgt`, `.ch-lg`), so section titles, notes and tables sit on the canvas. The skeleton draws them as cards. | `styles/stats.css:3763-3810` | C | `before/sweep-coach-desktop/shots/golf_dashboard_stats__*` |
| 6 | P1 | Rounds desk | The four season figures sit on the canvas beside the title. The phone already sets them on a card. | `styles/rounds.css:1878` | C | `before/sweep-coach-desktop/shots/golf_dashboard_rounds__*light.jpg` |
| 7 | P1 | Home, coach | The brief (two lines on the phone) sits on the paint under the date and greeting: three lines of text on the paint. | `screens/home/HomePhone.tsx:95-99`, `CoachHome.tsx:117-122` | W, C | `before/sweep-coach-phone/shots/golf_dashboard__*light.jpg` |
| 8 | P1 | Team Hub | The KPI strip ("2 posts unacknowledged · 7 tasks overdue") sits on the paint, and the Tasks card repeats it. | `styles/hub.css:2508`, `screens/hub/widgets.tsx:816-818` | W, C | `before/sweep-coach-*/shots/golf_dashboard_team_hub__*` |
| 9 | P1 | Team Hub (Rep) | The section tabs are an underline tablist (a banned family): 34 px tall, clipped on the phone. | `screens/hub/TeamHub.tsx:640`, `styles/hub.css:39-70` | W | same |
| 10 | P1 | Team Hub | The feature card is spent on "No trips planned" / "Nothing planned yet". | `screens/hub/widgets.tsx:242` | W, C | same |
| 11 | P1 | Qualifiers (Rep) | The section heads ("Active", "Upcoming", "Concluded") sit on the paint under the engraved double rule. Each upcoming item is its own loose card. | `QualifiersList.tsx:204,211,221`, `styles/qualifiers.css:131-136,1843-1854` | W, C | `before/sweep-*/shots/golf_dashboard_qualifiers__*` |
| 12 | P1 | Qualifiers | The dark score plates read 1.16–1.95. | `span.ch-qf-plate` | C | `before/sweep-coach-desktop/results.json` |
| 13 | P1 | Qualifiers (Rep) | The status filter is chips, not Segmented. | `QualifiersList.tsx:146-156` | W, C | |
| 14 | P1 | Tournaments | The empty state sits on the paint, its trophy in a left column beside centred text. | `TournamentsHome.tsx:291`, `PlayerEvent.tsx:137`, `styles/ui.css:2929-2933` | W, C | `before/sweep-*/shots/golf_dashboard_tournaments__*` |
| 15 | P1 | Practice | The week strip and the "This week", "Coming up" and "Past plans" heads sit on the paint. | `screens/practice/PracticeHome.tsx`, `PlayerPracticeHome.tsx:149,166`, `.ch-prc-sec` | W, C | `before/sweep-*/shots/golf_dashboard_practice__*` |
| 16 | P1 | Calendar | The phone week strip, day head and empty state sit on the paint. List view with no events draws nothing. | `CalendarPhone.tsx:147-148,547-551`, `views.tsx:812-818` | W, C | `before/tod/coach_phone_*calendar*`, `before/sweep-player-*/shots/golf_dashboard_calendar__*` |
| 17 | P1 | CoachHelm | The board coins read 2.29–4.45 (light and dark). | `screens/coachhelm/team/TeamBoard.tsx:345` | C, W | `before/sweep-coach-desktop/results.json` |
| 18 | P1 | CoachHelm phone (Rep) | The player's view switch is chips, not Segmented, and clipped. | `screens/coachhelm/SwitchStrip.tsx:28-30` | W | `before/sweep-player-phone/shots/golf_dashboard_coachhelm__*` |
| 19 | P1 | Messages | The pinned tile's preview is clipped to "Yo" (a 92 px bubble). | `styles/messages.css:3355-3367`, `inbox/PinTile.tsx:39` | W | `before/sweep-*-phone/shots/golf_dashboard_messages__*light.jpg` |
| 20 | P1 | Messages desk | axe `label-content-name-mismatch` (serious), one control. | | C | `before/sweep-coach-desktop/results.json` |
| 21 | P1 | Stats (player) | The first-run card has no action. | `StatsPlayerPhoneShs.tsx:458` | W, C | `before/sweep-player-*/shots/golf_dashboard_stats__*` |
| 22 | P2 | Roster (Rep) | The head carries the eyebrow, a two-line description and the roster-limit line; the phone adds "Updated …" and a swipe hint. | `RosterPhoneCrh.tsx:205,207,238,321` | W, C | `before/sweep-*/shots/golf_dashboard_roster__*` |
| 23 | P2 | Recruiting phone | "Division I · Quiet period", a 3-line rules paragraph and the count sit on the paint. | `recruiting/parts.tsx:249`, `RecruitingPhone.tsx:88` | W | |
| 24 | P2 | Home | Five create routes on an empty week (four chips in Up next, New event, Message team). | `HomePhone.tsx:209-235,122` | W | |
| 25 | P2 | Stats, CoachHelm | Charts drawn on the green feature card (§9). | `ScoringFeatureChart.tsx:413`, `TeamBoard.tsx:133` | W | |
| 26 | P2 | Practice | The empty state is about 330 pt with a green display headline louder than the page title. | `PracticeHome.tsx:345` | W | |
| 27 | P2 | Rounds | "18 holes" is indented by an invisible tee-swatch slot. | `TeamRounds.tsx:125`, `rounds/parts.tsx:42` | W | |
| 28 | P3 | Dark primary key (Rep) | The label `#f4eedd` on `#25734d` reads 4.98:1: passes, under the 7:1 phone target. Left as is (see "Decisions"). | `tokens.css:1344,1428` | W | |
| 29 | P3 | Shell | The bell's badge is clipped at the top edge in emulated WebKit (no safe area); needs a device. | `styles/shell.css:1621-1625` | W | |

### Not UI: reported, not changed

These are data or model questions. The run changes no data, permissions or
meaning.

- **Qualifiers still "Upcoming" after their dates.** Nov 20 and Nov 23 show as
  Upcoming on 10 Dec, and the "Active 2" count disagrees with the sections.
  Suspected cause: `screens/qualifiers/model.ts:581` returns null without
  `endDate`.
- **Team Hub.** "Latest post: No announcements yet" sits above four
  announcements (`widgets.tsx:711-712`).
- **The same figure, different values.** Strokes gained reads −5.7 on Stats and
  −5.6 on CoachHelm. Roster shows "Rds 2" where CoachHelm shows "10 rounds". No
  label says which window each one uses.
- **Stale season.** The Settings eyebrow reads "2025-26".
- **Placeholders that read as data.** The player's Settings shows "4.8" and "NC"
  in empty fields (`Golf.tsx:48,52`).

## Repeating defects (fix once, in the owner)

1. **Law 1: text on the canvas.** Section heads, KPI strips, empty states, rails
   and notes sit on the canvas on 9 of 13 desk tabs and 8 of 13 phone tabs.
   - The owners are not shared. Only three screens use `ui/Header` PageHeader.
   - Most pages strip their cards in a page stylesheet under a "Ledger" or
     "flush" comment from 7–8 Oct 2026: `stats.css:3701`, `settings.css:1517`,
     `hub.css:1927`, `home.css:4605`, `qualifiers.css`.
   - Those predate law 1 (G1b, 19 Nov) and the 9 Dec direction. They are
     reversed per page, not by a global selector, because the shared `.ch-sec`
     desk card rule (`shell.css:2281`) deliberately excludes sections that hold
     their own surfaces.
2. **The page head has no single shape.** The eyebrow sits above the title on
   some tabs and is absent on others. Tabs carry one to three context lines, and
   the head starts at a different height on different tabs. The rule applied
   this run is the large title plus one context line, with everything else on a
   card.
3. **Control families other than Segmented.** Team Hub tabs, Qualifiers chips,
   the player's CoachHelm switch.
4. **The feature card spent on an empty state.** Home Up next, Team Hub Up next,
   the Calendar inspector.
5. **The empty-state anatomy differs by tab.** A raised tile, a pale tile, no
   glyph, a stray left glyph. Some have no action.
6. **Quiet ink between 4.5 and 7:1 in light.** The eyebrow `#5f5230` is the
   shared one (5.84 at its worst on the paint).
7. **The engraved double rule (`--ch-ledger-rule-double`)** over canvas section
   heads, in about 20 stylesheets. It goes wherever those heads move onto cards.

## Polish plan

**System layer**, inherited by every tab. All the code changes are on the
branch, one commit per tab.

1. **S1, the page head.** On the paint go only the large title and one context
   line. Everything else moves to the first card.
2. **S2, ink.** `--ch-ledger-eyebrow` goes from light `#5f5230` to `#4f4426`:
   7.31 at the paint's worst point and 8.97 on cards, the same brass hue. This
   changes a pinned doctrine value; its test changes with it, listed for
   sign-off.
3. **S3, desk sections are cards.** Each page's Ledger card-stripping is removed
   where it puts text on the canvas.
4. **S4, empty states sit inside a card.**
5. **S5, coins and quiet figures** reach at least 4.5:1.
6. **S6, Segmented** replaces the underline tabs and filter chips, with the same
   choices and behaviour.

**Per tab**, most used first: Home, Stats, Rounds, CoachHelm, Calendar,
Practice, Team Hub, Roster, Messages, Qualifiers, Tournaments, Classes,
Recruiting, Settings. Each tab follows the same steps:

1. Brief.
2. Build, phone first.
3. Look in W 402 light and dark, then C 1440.
4. Reviewer re-score: the tab fails if any score fell or any text run fails its
   floor.
5. Gates.
6. Shots.
7. Commit.

## Decisions

- **Text on the paint: options rendered and picked blind.** The two worst
  screens were Home (coach desk) and Recruiting (desk). Each got two treatments,
  rendered light and dark at 1440. Two `clubhouse-design-reviewer` passes judged
  them blind (X and Y), with the order swapped between passes. Both passes
  picked the same winner on both screens. The shots and the key are in
  `options/` (`KEY.txt`, `blind1/`, `blind2/`); the losers' shots stay there.
  - **Home: C over A.** C puts the whole head on one card. A put the brief alone
    on a card. Both reviewers asked for the same fix, and it is built: the class
    line is folded into the head card as its last row.
  - **Recruiting: B over A.** B puts the list and the open prospect on one
    sheet. A gave them three separate cards. The fix both asked for is built:
    the search and the sort stay on one row.
  - **For Nick:** the coach's desk Home head is now a card while every other
    page keeps its title on the paint. Both reviewers preferred it; one flagged
    the inconsistency.
- **Dark primary key: kept at 4.98:1.** Reaching 7:1 needs `#185638`, which
  falls to 1.76:1 against the dark card. The key would sink into its surface.
  The label is a short bold key word, not body text, and passes the 4.5 floor.
  Nick's call if he wants it darker.
- **Option F green title bars (owner, 21 Nov): kept.** Law 5's text in
  DESIGN_LANGUAGE still says "everything else is ivory paper". That doc drift is
  flagged, not changed.
- **Player Home: held as built (owner, 7 Nov).** It is scored, not changed.
- **Changed with their tests, for sign-off.** Each is a pinned value moved with
  its test at the same strictness:
  - `--ch-ledger-eyebrow` `#5f5230` → `#4f4426` (`shell-reach-css.test.ts`).
  - Coach Home's head class `ch-h-head` → `ch-h-head ch-h-head--card`
    (`home.test.tsx` CH-2308; it still checks that the first run matches the
    loaded page).
- **Deferred to Nick: one change for the control families (S6).** Three places
  use a family other than Segmented:
  - Team Hub's underline tabs (five sections with counts, too wide for a 402
    Segmented).
  - Qualifiers' status pills (pinned by tests as pressed buttons).
  - The player's CoachHelm chips (four views and a link).
  - Each swap changes the control's semantics (pressed buttons or links → a
    radio group) and rewrites pinned tests. That is a reviewed change of its
    own, not a last-hour one.
- **For Nick: the ghost button's green on the paint.** These are the last runs
  on coach phone (light) under 7:1:
  - "Today" (Calendar) and "Roster limit" (Roster), both ghost Buttons, 6.69.
  - Recruiting's sort, 6.63–6.91.
  - All pass the 4.5 floor. Reaching 7 means darkening `.ch-btn--ghost` in
    `ui.css` from `--ch-green-600` to `--ch-green-700` (today its hover colour).
    That recolours every ghost button in Clubhouse, so it is left for a decision
    rather than made overnight.
- **Held as designed, not changed:**
  - **Practice's empty state** (finding 26): the owner's W19 B page-empty
    anatomy, 12 Nov. Its title is 22pt under a 44pt page title.
  - **Rounds' tee slot** (finding 27): the empty slot keeps rows aligned when a
    tee colour is unknown (phone premium sweep, 12 Nov).
  - **Qualifiers' section heads on the paint:** large and well past 7:1, over
    grouped cards, the iOS pattern.
  - **Team Hub's feature card on "No trips planned"** (finding 10): what the
    card shows when it is empty is a product call.
- **Not defects after a second look:**
  - **CoachHelm's board coins** (finding 17) read 5.63–6.47 light and 5.02–6.53
    dark, measured in WebKit as each coin's text fill against its own circle
    (`tools/svgcoins.mjs`). The probe had read SVG text against the card behind
    the coin.
  - **The Messages "Yo" bubble** (finding 19): the message is "Yo".
  - **Qualifiers' dark plates** (finding 12) and the scrolled Hub rows: text
    under the frosted top bar at scroll 400 or 900. The same plates pass at
    rest.

## Method and limits

- **Sweeps.** `scripts/screens/sweep.mjs`, both roles, light and dark,
  `--contrast`, scrolled. Phone ran in WebKit and desktop in Chromium. Results:
  `before/sweep-*/results.json`.
- **Gaps.** About 100 captures failed when `next dev` was recycled by the repo's
  memory guard (`scripts/lib/dev-memory-guard.mjs`, 5 GB) while two sweeps ran
  at once. Webpack dev reached a 9–12 GB footprint and kernel memory pressure
  reached "warning" twice.
  - From then on the run kept one browser job at a time and added a pause guard
    (`memguard2.sh`). The guard stops the audit job while `next dev` is
    recycled.
  - The time-of-day pass re-captured the main tabs.
  - The secondary routes that failed are gaps in the before gallery.
- **False contrast rows.** Text under the dev badge or a sticky bar reads
  1.0–1.9:1 in the probe. Those rows were excluded by eye and by the probe's
  `notPainted` flag (`tools/group-contrast.mjs`).
- **Writes on open.** See `writes.md`. Staging only. The row counts were not
  checked against the database.
- **Not measured.**
  - Sentry real-user INP and LCP: no Sentry connector in this session.
  - Any real iPhone (tier D).
  - Smoothness of any kind.
  - Motion is covered by the motion gate on preview fixtures (`pw-motion/`).

## Polish log

The rows are filled as each tab lands: what changed, the reviewer re-score, the
gates, the shots and the commit.

| Tab | Change | Re-score | Gates | Commit |
| --- | --- | --- | --- | --- |
| All (ink) | `--ch-ledger-eyebrow` `#5f5230` → `#4f4426`: 7.31 at the paint's worst point, 8.97 on cards. | see scorecard after | token tests 68/68; css; check | `ff3a67296` |
| Stats | Desk sections keep their cards: the 7 Oct Ledger strip removed. | see scorecard after | css (ratchet lowered); check; changed | `bc0b1808e` |
| Rounds | Desk season figures on a card. | see scorecard after | css; check; changed | `3ca5524f8` |
| Roster | Handicap track 40 → 64px in all three column sets ("Avg̶andicap" gone). | see scorecard after | css; check; changed | `dec3b8312` |
| Team Hub | The strip ("2 posts unacknowledged · 7 tasks overdue") on a card; the loading strip holds its height. | see scorecard after | css (ratchet lowered); check; changed | `33a33616d` |
| Settings | Phone: groups are inset cards, the identity row is a card. Desk: the rail is a card. | see scorecard after | css (ratchet lowered); check; changed | `5680bd263` |
| Home (coach) | Desk: the head is one card with the class line as its last row (option C). Phone: the brief and the class line are cards. The first-run and loading heads match. | see scorecard after | Home tests 41/309; elevation; css; check; changed | `f5645474e` |
| Recruiting | Desk: the calendar line, the pipeline and one list-and-prospect sheet are on paper (option B). The skeleton head holds 152 → 177px (WebKit). Phone: the period line is on a card. | see scorecard after | css (ratchet lowered); check; changed | `3a63624ef`, `722de4c48` |
| Calendar | Phone Day: the week strip and each day page are cards, and the loading Day matches. | see scorecard after | Calendar tests; css; check; changed | `230a322f5` |
| Messages | Thread day markers: ink-4 → secondary (5.2 → above 7). | see scorecard after | Messages tests; css; check; changed | `56d338f71` |
| Tournaments | The first-run set-up line is on its own card, its words beside the trophy. | see scorecard after | Tournaments tests; css; check; changed | `7d6515017` |
| CoachHelm, Practice, Classes, Qualifiers | No change: law 1 holds, or the item is held or deferred (see Decisions). | see scorecard after | — | — |

Every new paper surface reads the named card elevation (`--ch-elevation-card`,
not the retiring `--ch-card-shadow`) and draws an outline under forced colours,
which is what the elevation-roles test requires. The look rounds are in
`after/r1` to `after/r7`.
