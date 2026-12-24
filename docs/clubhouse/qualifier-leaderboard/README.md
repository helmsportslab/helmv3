<!-- markdownlint-disable MD013 -->
# Qualifier leaderboard, Zones + Race (coach, iPhone)

Redesign of the coach qualifier board on phone (`QualifierDetailPhone.tsx`). Nick picked **Zones + Race** on Dec 16, 2026, building on options 1 and 2 of the four-option round.

Prototype: `prototype/index.html` (open with `?o=5`). The live page is the "Zones + Race" tab of the Qualifier leaderboard artifact. All data in it is sample data.

## What changes, in one screen

1. **Header** becomes a forest band with a status pill, four colored fact tiles (Entrants, Rounds each, Spots, Rounds in with a ring) and, when concluded, a winner block, the team that made it and a "Closed to new rounds" row with Reopen.
2. **Players are cards**, not rows. Each card has a zone-colored position badge, the name at 17/600, round dots (filled, live, open) and to-par with the gap to the line. Tapping folds the card open to round by round, with dates, course, score and to-par, plus Total, Average and Pace tiles.
3. **Zones** group the cards: Inside the line, Bubble (coach's pick), Outside, Yet to post. Dashed cut lines between zones name who holds the last spot and by how much.
4. **Three widgets** (On course or Won by, Low round, Biggest climb or Improved) and a **race plot** (average to par per round, with the score line and travel cut).
5. **Insights** are folded by default: first insight visible, "N more" expands.
6. **New since you last looked**: a banner names the rounds posted since the coach's last visit, and each new card lifts into its new place, once per round per coach.

## Files

| File | What it holds |
| --- | --- |
| `SPEC.md` | Layout, type, color and every component, with sizes |
| `MOTION.md` | Every animation: trigger, timing, easing, the ch token it maps to, reduced motion |
| `STATES.md` | Live, new round, first round, empty, loading, offline, error, concluded, with exact copy |
| `DATA-CONTRACT.md` | What each part reads from today's loader, and the one new read (last seen) |
| `OPEN-DECISIONS.md` | Calls for Nick before build |
| `BUILD.md` | Suggested PR stack behind one flag, off |
| `prototype/` | The single-file prototype |
| `renders/` | `CONTRAST.md` (computed contrast of the design colors). PNG renders are not committed (see the note below). |

Not checked on a real iPhone or in Safari. Rendered in Ubuntu WebKit only.

> **17 Dec 2026:** `prototype/index.html` is a transcription of the artifact's HTML (see `prototype/README.md`: the embedded font is left out). `SPEC.md` was corrected against the picture. `renders/CONTRAST.md` holds the computed contrast. The WebKitGTK renders at 402 pt (prototype, and design beside app, light and dark) were made but are **not committed**: the repo's `.gitignore` excludes every `*.png`, and adding an exemption is Nick's call. They exist in the session that made them only.
