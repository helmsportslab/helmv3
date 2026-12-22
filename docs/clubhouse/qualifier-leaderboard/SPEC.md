<!-- markdownlint-disable MD013 -->
# Spec

**Corrected against the picked design on 17 Dec 2026** (`prototype/index.html`, `?o=5`). Where this file and the picture disagreed, the picture won; the values below are the picture's. Phone only (390 pt reference, 16 pt page edge). Desktop keeps `StandingsSpread` until a desktop pass. Body text targets 7:1 contrast; nothing under 11 pt; every tap target at least 44 pt.

**Radii (owner, 17 Dec 2026):** the picture's odd corner sizes are rounded to Clubhouse's existing steps, so the board matches every other screen. The picture's 14 (fact tiles, lock row, Manage selections) is `--ch-radius-lg` 16, its 13 (cup tile, tinted fold panel) is `--ch-radius-md` 12, and its 22 (the sheet) is `--ch-radius-xl` 20. Where a radius below says 14, 13 or 22, read the step.

## 1. Header (forest band)

- Background: edge-to-edge band, linear gradient `#0b3a25` to `#0d4229`, top to bottom, the same in dark mode. It continues the forest top bar with no seam and no lip. There is no rounded card under the bar. The ivory sheet below overlaps it by 12 pt with a 22 pt top radius. Padding 4 / 16 / 34.
- Row 1: status pill + "dates · course" (14.5/500, `#d9e6dc`).
  - Pill: 28 pt high, 0 11 pt padding, 14/700, 6 pt gap.
  - **Live**: pulsing dot, text "Live", solid mint fill `#7fd6a3`, ink `#06281a`.
  - **Concluded**: brass fill `#d9b66e`, ink `#2a1f05`, star icon, "Final".
  - **Offline**: 14% white fill with a 1 px ring at 20% white, wifi-off icon, "Offline".
  - **Loading**: skeleton pill.
- Title: qualifier name, 31/700, line height 1.06, -0.025 em, `#fbf8f0`, 12 pt below the pill row.
- **Fact tiles**: four equal tiles, 6 pt gap, 16 pt below the title, radius 14, padding 10 / 9 / 9, minimum height 94, fill white at 7.5%, 1 px ring white at 13%.
  - Icon tile 26 pt, radius 8, icon 15 pt, solid color: Entrants (users) mint `#7fd6a3`, Rounds each (calendar) sky `#a9d2f2`, Spots (star) brass `#d9b66e`. Rounds in shows a 26 pt ring (viewBox 32, r 13, stroke 4, mint on 16% white).
  - Value 22/700 tabular, -0.02 em, pinned to the bottom of the tile, `#fff`; unit suffix 12/600 `#cfe0d4` ("/24", "+1").
  - Label 11.5/600 `#d2e2d7`, 4 pt under the value.
  - Shows its value on the first frame (no count-up; see MOTION).
- **Concluded only**:
  - Order in the band: pill row, title, winner block, "Made the team", fact tiles, lock row.
  - Winner block: 16 pt below the title, radius 16, padding 12, brass gradient (24% to 8%) with a 1 px brass ring at 42%. Cup tile 44 pt, radius 13. "WINNER" 12/700 uppercase, 0.06 em, `#ecd59f`; name 20/700; line "−3 · 213 · by 3 shots" 14/600 `#f1dfae`.
  - "Made the team": 12 pt below, overlapping avatars 32 pt (-7 pt overlap, `#1d6a46`, 2 pt ring `#0d4229`, winner brass), count "5 of 6" (made the team of entrants) 13/600 right aligned.
  - Lock row: 12 pt below the tiles, radius 14, black at 20%, 13.5/1.35 `#d9e6dc`, lock icon 17 pt, "**Closed to new rounds.** Players can’t submit until you reopen it." and an ivory `#fbf8f0` Reopen button (34 pt high pill, 14/700). Reopen calls the existing `writes.setStatus` with a confirm sheet.

## 2. Sheet

- The sheet is the ivory gradient `#faf7ef` to `#f1ede2` over 520 pt (dark `#1b201c` to `#151a16`), 22 pt top radius, 16 pt top padding.
- Manage selections button, full width, 46 pt, radius 14, surface fill, 1 px ring. Goes to `/qualifiers/{id}/selection` as today.
- Section head: "Leaderboard" 22/700, -0.015 em and the feed state at right (see STATES).

## 3. Widgets

Three tiles, 8 pt gap, radius 16, minimum height 96, padding 11 / 12 / 12, surface fill with shadow. Label 12.5/600 secondary, value 26/700 tabular, -0.03 em, pinned to the bottom, sub 12/500.

| State | Tile 1 | Tile 2 | Tile 3 |
| --- | --- | --- | --- |
| Live | On course (count, names with a live dot) | Low round (score, who and which round) | Biggest climb (arrow + places, who) |
| Concluded | Won by (shots) | Low round | Improved (best round-to-round drop) |

Hidden until at least two players have a completed round.

## 4. Race plot

- Card, title "Pace to the line", caption "Average to par a round".
- X axis to par (−2 … +8), avatar dots 28 pt by initials, plot height 122 pt. Inside the line forest, bubble amber (the warn fill), outside neutral outline.
- Dashed vertical "Score line" (brass, with its label) at the last spot's average; shaded region past it for the travel cut.
- Player with a round live gets a mint dot at top right of the avatar.

## 5. Insights card (folded by default)

- Header button (full width, 44 pt): "Insights" 15/700 + count badge (forest), right side "N more" with chevron, or "Show less" when open.
- The first insight always shows. The rest sit in `.ins-more` and expand with a grid-rows transition.
- Each insight: 28 pt solid icon tile (color by kind: climb forest, drop amber, live mint, done brass, info neutral), sentence 15/400 with the player's name bold.
- The open state is kept per qualifier for the session only.

## 6. Zones

- Zone head: a filled pill, 24 pt high, 12.5/700 (Inside the line forest, Bubble · coach's pick amber (warn fill), Outside neutral, Yet to post outline) and a right caption ("Top 4 on score", "Travel cut, top 5", "1 player").
- Concluded and confirmed renames to Made the team / Missed. Concluded and not confirmed: On score / Waiting on your picks (Below the line with no pick to make).
- Cut lines between zones: dashed hairline with centered text 12/600, e.g. "Score line · **Jonah** holds the last spot by 0.5 a round", or "**Jonah and Mia** made the last spot by 15 shots" (closed but not confirmed: "hold the last spot by 15 shots").

## 7. Player card

- Card: surface fill, radius 16, shadow `0 1px 2px rgb(0 0 0 / 6%)` plus a 1 px ring, 8 pt gap between cards. 72 pt minimum height, whole card is the tap target.
- Position badge 34 pt circle filled by zone (leader brass with a 3 pt brass halo; bubble amber). Ties show a small "T" before the number on the same baseline. A rank move shows a chip under the badge ("↑2" forest or "↓1" red tint) for 1.5 s after a change, then stays as a quiet chip until the next visit.
- Name 17/600 (leader 18/700), primary text. A brass "New" tag after the name when the round is new to this coach.
- Line 2: round dots (8 pt; filled = completed, ring with mint pulse = on course now, empty ring = open) then "2 of 3 · Junior", or "R3 −1 thru 12" in mint while live, or "Posted 68" in forest when new.
- Right: to-par 24/700 tabular (under par forest, over par primary), and under it the gap in the zone color, "1.5 inside" or "0.5 back" or "15 shots back".
- Chevron rotates 180° when open.
- New card gets a brass ring (`--ch-brass-400` at 60%) until the coach leaves the screen.

## 8. Fold (card open)

- Tinted panel inside the card (zone tint, lead brass at 14%), radius 13.
- "Round by round" 12/700. Each round: round chip (R1, filled in zone color), date "Wed, Sep 24", course, score 17/700 and a to-par chip. Open rounds: "Not played yet · Round 3 is still open". Live: "On course at 4:12 PM · thru 12".
- Three stat tiles: Total, Average, Pace (to par per round).
- Corrected scores show a small "Corrected" note with the reason, from `golf_qualifier_score_corrections`.

## 9. Yet to post

Small chips (avatar + name, 32 pt high) in a wrap, not full cards, so the board leads with players who have scored.

## Dark mode

Same structure. Surfaces `--ch-surface-dark-2`, ring white at 8%, zone fills keep hue with 12% higher lightness. All body text checked at 7:1 or better against its surface in the renders.
