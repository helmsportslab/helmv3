# Spec: Strokes ledger

The page answers three questions in this order: **Where is the team against the
Tour? Where do the strokes go?
Who and what to work on?** Desktop shows all three at once. The phone stacks
them.

Sizes are CSS px (= iOS pt). Type uses the Clubhouse type roles already in
`src/clubhouse/styles/`; the sizes
below are the rendered sizes in the prototype and must map to the nearest
existing role, not new one-off sizes.
All sample figures below are from the prototype and are **not** real data.

## 1. Desktop layout (1440 wide, Clubhouse shell with sidebar)

Kept from today: `PageHero` ("Team stats", "Fall 2026 · 9 players · 89 rounds,
79 shot-tracked"), the window
switch (Last 10 · Season · Qualifiers), Filter, Export (`TeamHeadActions`),
`TeamFilter` when open.

Below the head, a 12-column grid, gap 16:

| Row | Left | Right |
| --- | --- | --- |
| 1 | Hero card, 8 columns | "Where the strokes go" ledger card, 4 columns |
| 2 | Five pillar widgets, one row of 5 equal columns, gap 16 | |
| 3 | "Every player, every part of the game" heat table, 9 columns | Three tiles stacked, 3 columns: Biggest movers, Best round this season, Up next |
| 4 | Footnote line (only while any figure is estimated or a read is partial) | |

Under 1180 wide (sidebar collapsed tablets): row 1 stacks hero over ledger;
pillars go to a 3 + 2 grid; tiles go to
a 3-column row under the table. Never fewer than 3 pillar columns on desktop.

## 2. Phone layout (390 wide, 16 page edges)

1. Window switch (segmented, full width minus the 44×44 filter button).
2. Hero card: title, 54px figure, baseline chip + change
   chip, trend chart 330×130, one
   caption line: "21% of August's gap to the Tour is closed. Dots are
   tournaments."
3. Tile carousel: three tiles about three quarters of the screen wide (owner,
   2026-12-16; was 140 wide) (Biggest movers, Best round, Up next), horizontal
   scroll with snap, `scroll-padding-inline: 16px`, the third tile peeks to show
   there is more.
4. "FIVE PILLARS" section label, one card, five rows, each min-height 64: color
   dot, name, key stat line,
   sparkline 58 wide, figure right-aligned with its change chip under it. The
   weakest row's key line reads
   "Biggest gap" in the loss ink.
5. "PLAYERS" section label with key "tee · approach · short game · putting", one
   card, a row per player (min 56):
   avatar 28, name + "Senior · 71.4 avg", four 16×22 heat swatches, total
   right-aligned. Early-read players last.
6. Footnote as desktop.

No sidebar ledger on the phone: the pillar list carries the same numbers.

## 3. Components

### Hero (desktop)

- Card padding 20/22. Title "Team strokes gained a round", 17 semibold.
- Figure 64px, weight 700, condensed (`font-stretch: 86%`), tabular, loss ink
  when below 0, gain ink above.
- Chips under it: neutral "vs PGA Tour"; change chip (`.tchip`): 13px, weight
  650, radius full, padding 3/9/3/7,
  arrow glyph + "0.9 since August". Up = gain ink on gain-fill 14% mix; down =
  loss ink on loss-fill 16% mix.
- Coverage line 14px ink-500: "79 of 89 rounds shot-tracked".
- One sentence under the figure says whether the team is better, worse or not
  clearly changed, and what a normal swing is. (The ring that read "21% gap
  closed" set two single weeks against each other, whatever lay between, and is
  gone since 2026-12-22.)
- The chart shades the usual week (`sgUsual`), and a week with fewer than 3
  whole rounds is an open dot.
- Trend chart: full card width, 190 tall desktop. Y axis on the right, ticks 0
  to −4 at 1, labels 12px ink-500.
  "Tour pro" dashed line at 0 with its label above the left end. Line 2px
  `--ch-chart-line`, area under it 8%
  of the line colour. Event pins: 5px circle, card fill, ink-500 1.5 stroke, a
  hairline down to the axis and the
  event name on the x axis. Last point: 4px ink dot with a 12% halo. Hover:
  crosshair + tooltip "Week of Oct 6 ·
  −2.4 · Old Town" (desktop only; phone has no hover).

### Ledger "Where the strokes go"

- Title 17 semibold, sub "From the Tour line to the team, a round".
- Rows: grid `10px 132px 1fr 44px`, gap 10, min-height 44. Dot 8px in the pillar
  colour; label 15px; bar grows
  from the Tour line (dashed vertical hairline labelled "Tour pro") leftward for
  a loss, rightward for a gain,
  height 20, radius 4 at the free end; value 16px weight 650 right-aligned in
  loss/gain ink.
- Team row after a hairline: square marker, "Team" semibold, bar in ink-100
  (light) / ink-200 (dark).
- Note panel at the bottom on `--ch-bg-subtle`, radius 12, padding 12/14:
  "**Approach is 55% of the gap.** Most of
  it comes from 125 yards and out." The second sentence appears only when the
  approach band data supports it
  (from the player approach bands summed for the team); otherwise the first
  sentence stands alone.

### Pillar widget (desktop, ×5)

- Card padding 16/18/18, gap 10. Head: dot + name 15 semibold; badge "Biggest
  gap" on the weakest (brass fill,
  12px, nowrap).
- Figure 34px weight 700 condensed in loss/gain ink (Scoring: ink-900, it is a
  score not SG).
- Sub line 13.5 ink-500: "strokes a round vs Tour" / "scoring average".
- Sparkline full width × 28, 1.5px in the pillar colour, end dot 3px; a dotted
  hairline at 0 for SG pillars.
- Change chip as the hero's.
- Key stat row after a hairline: label 13.5 ink-500, value 15 ink-900 nowrap,
  optional "Tour 67%" 12.5 ink-500,
  optional 6px meter (`.kb`): track `--ch-bg-subtle`, fill ink-500, Tour tick
  2×12 ink-900.
- The weakest pillar gets a 1.5px loss-fill outline ring (box-shadow), **not** a
  thicker left border.
- Desktop hover lifts 2px with a soft shadow; press follows the house press
  beat. Whole widget is the link.

### Heat table "Every player, every part of the game"

- Title 17 semibold + sub "Strokes gained a round vs the Tour"; legend top right
  "Loses / Gains" with 10px swatches.
- Columns: Player (avatar 28 + name 15 semibold + class year 13 ink-500), Tee,
  Approach, Short game, Putting,
  Total, Last 8 weeks played (sparkline 76×22), Change, Avg, chevron. Row height 50.
  The weakest pillar's column header
  is in loss ink.
- Cell fill: loss → `--ch-chart-loss-fill`, gain → `--ch-chart-gain-fill`, mixed
  into the card at
  `10 + |v|/max × 46` % (light) or `10 + |v|/max × 34` % (dark, capped so text
  keeps ≥ 5:1). Text is ink-900,
  never the fill colour.
- Team row first, on `--ch-bg-subtle`, "Team · 8 players".
- Early-read player last, single line: "Luca Ferri · Early read · 2 of 3
  shot-tracked rounds".
- Whole row is the link to `?player=`. Arrow keys move rows (existing player
  list behaviour, see
  `changes/2026-10-24-player-list-arrow-keys.md`).

### Tiles (desktop column, phone carousel)

- Card padding 16/18, gap 12. Head: 28px rounded-8 icon square (green or brass
  fill) + title 14 semibold.
- **Biggest movers:** up to three rows, those slipping first: arrow, name, leg,
  change. Only a change past the player's normal swing (2 standard errors) is
  listed; with none, "No one has moved past their normal swing."
- **Best round this season:** avatar, name, event and round, figure "67" 34 +
  "−5" to par, right note "+2.9 strokes
  gained · 4 birdies, no bogeys on the back".
- **Up next:** "57 days" (44px count, 15px unit), event name, "Feb 9 · 3
  qualifier rounds left to set the five",
  progress bar (window elapsed), line "Approach is the focus for the next block
  of practice" (built from the
  biggest gap, never typed by hand).

## 4. Copy (exact)

| Where | Words |
| --- | --- |
| Hero title | Team strokes gained a round |
| Baseline chip | vs PGA Tour / vs LPGA Tour |
| Change chip | ↑ 0.9 since August / ↓ 0.3 since Aug |
| Ledger | Where the strokes go · From the Tour line to the team, a round · Tour pro |
| Pillar names | Off the tee · Approach · Around the green · Putting · Scoring |
| Pillar sub | strokes a round vs Tour · scoring average |
| Badge | Biggest gap |
| Heat title | Every player, every part of the game · Strokes gained a round vs the Tour |
| Heat headers | Player · Tee · Approach · Short game · Putting · Total · Last 8 weeks played · Change · Avg |
| Tiles | Biggest movers · Best round this season · Up next |
| Footnote (only when true) | Some rounds are estimated from scorecards. / Tournaments didn't load, so the chart has no event dots. |

Numbers use the real minus sign (−), one decimal for SG, whole percents, tabular
figures.
The prototype footnote "Sample figures…" is prototype-only and must not ship.

## 5. Tokens

Existing tokens (`src/clubhouse/styles/tokens.css`), used as is:

| Role | Light | Dark |
| --- | --- | --- |
| Card surface `--ch-bg-surface` | #faf7ef | #212722 |
| Subtle `--ch-bg-subtle` | #f1ede2 | #181d19 |
| Page `--ch-bg-page` | #e8e3d5 | #111512 |
| Primary text `--ch-ink-900` | #1c1b18 | #f1ecdf |
| Secondary text `--ch-ink-500` | #55524b | #c4bdad |
| Gain ink `--ch-chart-gain` | #0f5233 | #a9e0c0 |
| Loss ink `--ch-chart-loss` | #7a4500 | #f5c982 |
| Gain fill `--ch-chart-gain-fill` | #0b3a25 | (dark value in tokens.css) |
| Loss fill `--ch-chart-loss-fill` | #b06e0e | #b36c10 |
| Chart line `--ch-chart-line` | #2d6a47 | #6db488 |
| Track `--ch-chart-track` | #e3ddcf | (dark value in tokens.css) |

**Proposed new tokens** (there is no leg colour today). They mark identity only
(dots, sparklines, the ledger
bar is loss/gain not leg colour). Add to `tokens.css` in both themes:

| Token | Light | Dark |
| --- | --- | --- |
| `--ch-leg-tee` | #2f5f9e | #5f8fd6 |
| `--ch-leg-approach` | #b8690c | #d0862a |
| `--ch-leg-short` | #8a4a8f | #b375c0 |
| `--ch-leg-putting` | #17804c | #3fa96e |
| Scoring | `--ch-ink-500` square marker | same |

## 6. Contrast (WCAG 2.2, against the card surface)

| Pair | Light | Dark | Need |
| --- | --- | --- | --- |
| Primary text | 16.09 | 12.92 | 7 (phone body target) |
| Secondary text ink-500 | 7.28 | 8.15 | 7 |
| Loss figure | 7.32 | 9.84 | 4.5 (large) |
| Gain figure | 8.62 | 10.24 | 4.5 |
| Accent text | 7.68 | 6.61 | 4.5 |
| Up chip text on its fill | 7.02 | 8.25 | 4.5 |
| Down chip text on its fill | 6.09 | 7.41 | 4.5 |
| Heat text on darkest loss cell | 8.11 | 5.47 | 4.5 |
| Heat text on darkest gain cell | 6.54 | 6.11 | 4.5 |
| Leg mark tee | 6.03 | 4.63 | 3 (non-text) |
| Leg mark approach | 3.87 | 5.17 | 3 |
| Leg mark short game | 5.67 | 4.52 | 3 |
| Leg mark putting | 4.64 | 5.16 | 3 |
| Loss bar | 3.69 | 6.42 | 3 |
| Gain bar | 6.04 | 5.22 | 3 |

Dark heat cells were 4.35 before the 34% cap; the cap is part of the spec. Leg
colour never carries text and is
always paired with the leg name, so identity is never colour alone.

## 7. Accessibility

- Every chart has a text equivalent: the hero chart's `aria-label` gives start,
  end and change; the heat table is a
  real `<table>` with header cells; sparklines are `aria-hidden` with the figure
  beside them.
- Targets ≥ 44: pillar widgets, rows, tiles, window segments, filter. Phone rows
  56–64.
- No text under 12px (axis labels 12). Inputs untouched.
- Motion per MOTION.md, with Reduce Motion and Animations off.

## 8. Dark mode

Selected, not flipped: dark uses the tokens' own dark steps, the leg dark values
above and the 34% heat cap.
The build captures dark renders at 1440 and 390.

## 9. Fixes made while checking renders

`.nxv > span` (count-up number had shrunk), `.avxl` (class collision with the
legend), carousel left inset,
pillar names stacking on phone, "Biggest gap" badge nowrap, ledger label column
widened to 132 for "Around the
green", event pins fade in after the line draws, dark heat cap, "All time"
window removed (the app has none),
heat header "Last 8 weeks played", and the drill copy now uses the player's name
instead of a guessed pronoun.
