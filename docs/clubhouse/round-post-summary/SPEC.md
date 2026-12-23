# Spec

All sizes in pt at 390 wide. Tokens are the Clubhouse tokens already used by the
Round complete sheet and Round review; this spec names roles, not new colors.
Body text on phone meets 7:1 contrast in light and dark. Every tap target is at
least 44 pt.

## 1. Posting (Round complete sheet)

The sheet keeps today's layout from `round-sheets.tsx` (`RoundCompleteSheet`):
grabber, title "Round complete", close, hero (course and date, score, to-par,
four stats), scorecard, footer with **Back to 18** and the primary button.

What changes:

- **No overlay.** `SubmitOverlay` (the "Posting round" and "Round posted" boxes)
  is removed. The sheet stays fully visible during the save.
- **The primary button carries the state.** One 54 pt pill, min width 176,
  radius 27, primary green fill, white 17 pt semibold label. Its label swaps in
  place between Post round, Posting (spinner), Posted (check), Try again, and
  Saved on phone. A 3 pt bar along its bottom edge moves while posting.
- **The note line under the scorecard** is a single slot, 15 pt, secondary ink.
  It shows one of: the pre-post line, the three results, the slow card, the
  failed card, or the no-signal card. Only one shows at a time and they
  cross-fade in place, so the sheet never jumps.
- **The three results** are 15.5 pt medium, each with a 22 pt round green check.
  Each line is a fact that is true once the save lands:
  1. "68 saved to your rounds"
  2. "Round 2 of the Pinehurst qualifier" (only when the round is a qualifier
     round; otherwise the line is dropped, not replaced)
  3. "Coach Reyes can see it now" (only when the player has a coach on the team;
     otherwise dropped)
- **Back to 18** is disabled while posting and after Posted. It is enabled again
  after a failure.
- **The sheet grows into the review.** After the results tick in, the sheet's
  top edge animates to 0 and its corner radius to 0. The status bar turns to the
  review's ink. Round review is mounted underneath and takes over without a
  route flash (see DATA-CONTRACT: the route change happens under the grown
  sheet).

## 2. Summary (top of Round review, first open after posting)

Only the first open after posting plays the arrival. Any later visit shows the
same screen settled, with no motion (see MOTION).

Top to bottom:

1. **Nav row**: back "Rounds", share. Today's.
2. **Kicker**: "Pinehurst qualifier · Round 2 · Oct 1" for a qualifier round;
   "Practice · Oct 1" or "Tournament · Oct 1" otherwise. 13 pt, secondary.
3. **Title**: course name, 28 pt bold.
4. **Score block**: score 64 pt bold tabular, to-par beside it 24 pt in the
   to-par color, tees and yardage on the right in 13 pt secondary.
5. **Record chips**: today's `RecordChips` ("Season low", "Best at Finley"). No
   change in content.
6. **"What this round changed" card**. A card with a small caps header and up to
   three rows. Each row: 36 pt icon tile, a bold label with a secondary line
   under it, and an optional figure on the right.
   - **Qualifier row** (qualifier rounds only): label is the qualifier name,
     line "2nd of 8 after two rounds", figure is the place ("2nd") with "Up 3" /
     "Down 1" / "Same" under it. The place rolls from the place before this
     round to the place after.
   - **Scoring average row**: label "Scoring average", line "71.9 this season,
     from 72.4", figure "71.9" with "−0.5" under it. Shows a loading line until
     stats land.
   - **Coach row** (only with a coach): "Coach Reyes" / "Can see it now" with a
     check.
   - A row with no data is left out. If all three are out (practice round, no
     coach, stats failed), the whole card is left out and the tiles move up.
7. **Stat tiles**: four tiles in a 2×2 grid: Putts, Fairways, Greens, Birdies.
   Today's numbers.
8. **Scorecard card**: two rows of nine small hole cells with under/over par
   marks, "Out 34 · In 34" in the header.
9. **Round read**: today's CoachHelm debrief card, with a visible loading and
   failed state (new).
10. **"Full round review"** link row, then today's full review below it
    unchanged.

## 3. Rules

- Posting never waits for stats, CoachHelm analysis or the recap.
- A failed stats or recap step never shows the round as unposted, and never
  shows a red banner over the score.
- The summary's arrival plays once per round, on the first open from Post round.
  Revisits are settled.
- Nothing on either screen says "Keep this screen open". The round is safe on
  the phone from the first tap.
