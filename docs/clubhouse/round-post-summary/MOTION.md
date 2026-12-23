# Motion

Curves (CSS names used in the prototype):

| Name | Curve | Use |
| --- | --- | --- |
| ios | `cubic-bezier(.32,.72,0,1)` | Sheet grow, movement, rolls |
| out | `cubic-bezier(.2,.8,.2,1)` | Fades, check stroke |
| spring | `cubic-bezier(.34,1.4,.64,1)` | Result lines and scorecard cells settling |
| count | easeOutCubic `1-(1-p)^3`, run per frame | All count-ups |

Times are from the tap unless stated.

## Posting

| t | What happens | Duration / curve |
| --- | --- | --- |
| 0 | Button presses to scale .96 | 140 ms, ios; `haptic('press')` |
| 140 ms | Label "Post round" swaps to spinner + "Posting"; bottom bar fades in and loops | label swap 220 ms out (opacity) + 360 ms ios (8 pt rise, .96→1); bar loop 1.1 s, out, infinite |
| save lands (≈0.85 s typical) | Label swaps to check + "Posted". Note slot cross-fades to the results | 280 ms opacity / 380 ms ios |
| +0, +100, +200 ms | Result lines 1–3 rise 8 pt and fade in | 300 ms out opacity, 450 ms spring rise |
| +120, +220, +320 ms | Each line's check draws | stroke 360 ms, out |
| save lands + ink delay | `haptic('posted')` (today's `POSTED_INK_DELAY_MS`) | — |
| save lands + 1.3 s | Sheet grows: top → 0, radius 30 → 0, status bar to review ink | 620 ms, ios |
| grow + 350 ms | Summary starts (below) | — |
| 15 s with no answer | Slow card fades in under the scorecard; button keeps posting | 350 ms out, 6 pt rise |
| failure | Button label swaps to "Try again"; button shakes once; failed card fades in | shake 420 ms out: −6, +5, −3, 0 pt; `haptic('error')` |
| offline at tap | Button settles to "Saved on phone" in the secondary style; no-signal card fades in | at 800 ms, so the tap still reads as accepted; `haptic('warning')` ("a write refused offline") |

Back to 18 fades to 40% while disabled (200 ms).

## Summary (first open after posting)

Times from the moment the summary starts.

| t | What happens | Duration / curve |
| --- | --- | --- |
| 0 | Nav, kicker, title, score block, chips rise 12 pt and fade in, 60 ms apart | 450 ms out opacity, 600 ms ios rise |
| 200 ms | Score counts 72 → 68 (from par), to-par counts E → −4 | 820 ms, count curve |
| 700 ms | "What this round changed" rows rise in, 140 ms apart | as above |
| 1300 ms | Qualifier place rolls 5th → 2nd (vertical roll of 28 pt) | 700 ms, ios; `haptic('select')` when it lands, qualifier rounds only |
| 1500 ms | Stat tiles rise in, 90 ms apart | as above |
| 1600 ms | Tile numbers count from 0, 90 ms apart | 700 ms each, count curve |
| 1900 ms | Scorecard cells pop in, left to right, 28 ms apart (18 cells, ≈0.5 s) | scale .6 → 1, 250 ms opacity, 400 ms spring |
| stats land | Average line swaps from the shimmer to "71.9 this season, from 72.4"; figure fades in | 400 ms opacity; no count |
| recap lands | Round read line replaces the shimmer | 450 ms fade, 12 pt rise |

The shimmer on loading lines is a 1.5 s linear sweep of the ink across the text,
not a grey block.

Nothing auto-scrolls in the real app. (The prototype scrolls only to show the
lower part.)

## Revisit and reduced motion

- **Revisit** (any open that is not the first one after posting): everything
  shows settled. No count-up, no roll, no cascade.
- **Reduced motion** (`prefers-reduced-motion` or the app's motion setting at
  reduced): no press scale, no shake, no rise, no count-up, no roll, no grow.
  The button label still swaps (fade only, 150 ms). After Posted, the review
  replaces the sheet with a 200 ms cross-fade. Haptics still fire.
- **Low power**: same as reduced motion for the grow and count-ups.

## Timings kept from today

`SUBMIT_SLOW_MS = 15_000`, `POSTED_INK_DELAY_MS`, the `haptic('posted')` cue and
`REVIEW_STUCK_MS = 4000` stay. `POSTED_OPEN_MS = 2500` is replaced by the 1.3 s
hold before the grow.
