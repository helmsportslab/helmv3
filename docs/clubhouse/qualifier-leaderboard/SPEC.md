<!-- markdownlint-disable MD013 -->
# Spec

Phone only (390 pt reference, 16 pt page edge). Desktop keeps `StandingsSpread` until a desktop pass. Body text targets 7:1 contrast; nothing under 11 pt; every tap target at least 44 pt.

## 1. Header (forest band)

- Background: forest gradient, `--ch-forest-900` to `--ch-forest-800`, top to bottom. Ivory sheet below it overlaps by 24 pt with a 24 pt top radius.
- Row 1: status pill + "dates · course" (13/500, 78% white).
  - **Live**: mint dot that pulses (2 s), text "Live", pill fill mint at 16%, text `#7fd6a3`.
  - **Concluded**: brass fill, star icon, "Final".
  - **Offline**: 14% white fill, wifi-off icon, "Offline".
  - **Loading**: skeleton pill.
- Title: qualifier name, 28/700, -0.02 em, white.
- **Fact tiles**: four equal tiles, 8 pt gap, radius 14, fill white at 7%, 1 px ring white at 10%.
  - Icon tile 26 pt, solid color: Entrants mint, Rounds each sky, Spots brass, Rounds in shows a progress ring (mint stroke on 18% white).
  - Value 22/700 tabular, unit suffix 12/500 at 60% ("/24", "+1").
  - Label 11/600 at 78% white.
  - Counts up from 0 on first paint (see MOTION).
- **Concluded only**:
  - Winner block: brass cup tile 44 pt, "WINNER" 11/700 tracked brass, name 20/700, line "−3 · 213 · by 3 shots" in brass.
  - "Made the team": overlapping avatars 30 pt (winner brass), "5 of 6" right aligned.
  - Lock row: lock icon, "**Closed to new rounds.** Players can’t submit until you reopen it." and an ivory Reopen button (36 pt pill). Reopen calls the existing `writes.setStatus` with a confirm sheet.

## 2. Sheet

- Manage selections button, full width, 48 pt, surface fill, 1 px ring. Goes to `/qualifiers/{id}/selection` as today.
- Section head: "Leaderboard" 24/700 and the feed state at right (see STATES).

## 3. Widgets

Three tiles, 8 pt gap, radius 16, surface fill with shadow. Label 13/600 secondary, value 28/700 tabular, sub 12/500.

| State | Tile 1 | Tile 2 | Tile 3 |
| --- | --- | --- | --- |
| Live | On course (count, names with a live dot) | Low round (score, who and which round) | Biggest climb (arrow + places, who) |
| Concluded | Won by (shots) | Low round | Improved (best round-to-round drop) |

Hidden until at least two players have a completed round.

## 4. Race plot

- Card, title "Pace to the line", caption "Average to par a round".
- X axis to par (−2 … +8), avatar dots 28 pt by initials. Inside the line forest, bubble brass, outside neutral outline.
- Dashed vertical "Score line" (brass) at the last spot's average; shaded region past it for the travel cut.
- Player with a round live gets a mint dot at top right of the avatar.

## 5. Insights card (folded by default)

- Header button (full width, 44 pt): "Insights" 15/700 + count badge (forest), right side "N more" with chevron, or "Show less" when open.
- The first insight always shows. The rest sit in `.ins-more` and expand with a grid-rows transition.
- Each insight: 32 pt solid icon tile (color by kind: climb forest, drop amber, live mint, done brass, info neutral), sentence 15/400 with the player's name bold.
- The open state is kept per qualifier for the session only.

## 6. Zones

- Zone head: a filled pill (Inside the line forest, Bubble · coach's pick brass, Outside neutral, Yet to post outline) and a right caption ("Top 4 on score", "Travel cut, top 5", "1 player").
- Concluded renames to Made the team / Missed.
- Cut lines between zones: dashed hairline with centered text 12/600, e.g. "Score line · **Jonah** holds the last spot by 0.5 a round", or "**Jonah and Mia** made the last spot by 15 shots".

## 7. Player card

- Card: surface fill, radius 16, shadow `0 1px 2px rgb(0 0 0 / 6%)` plus a 1 px ring, 8 pt gap between cards. 64 pt minimum height, whole card is the tap target.
- Position badge 36 pt circle filled by zone (leader brass). Ties show a small "T" before the number on the same baseline. A rank move shows a chip under the badge ("↑2" forest or "↓1" red tint) for 1.5 s after a change, then stays as a quiet chip until the next visit.
- Name 17/600, primary text. A brass "New" tag after the name when the round is new to this coach.
- Line 2: round dots (8 pt; filled = completed, ring with mint pulse = on course now, empty ring = open) then "2 of 3 · Junior", or "R3 −1 thru 12" in mint while live, or "Posted 68" in forest when new.
- Right: to-par 24/700 tabular (under par forest, over par primary), and under it the gap in the zone color, "1.5 inside" or "0.5 back" or "15 shots back".
- Chevron rotates 180° when open.
- New card gets a brass ring (`--ch-brass-400` at 60%) until the coach leaves the screen.

## 8. Fold (card open)

- Tinted panel inside the card (zone color at 8%, lead brass at 10%), radius 12.
- "Round by round" 11/700 tracked. Each round: round chip (R1, filled in zone color), date "Wed, Sep 24", course, score 17/700 and a to-par chip. Open rounds: "Not played yet · Round 3 is still open". Live: "On course at 4:12 PM · thru 12".
- Three stat tiles: Total, Average, Pace (to par per round).
- Corrected scores show a small "Corrected" note with the reason, from `golf_qualifier_score_corrections`.

## 9. Yet to post

Small chips (avatar + name) in a wrap, not full cards, so the board leads with players who have scored.

## Dark mode

Same structure. Surfaces `--ch-surface-dark-2`, ring white at 8%, zone fills keep hue with 12% higher lightness. All body text checked at 7:1 or better against its surface in the renders.
