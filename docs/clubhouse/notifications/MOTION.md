# Motion

Every value here is an existing token in `src/clubhouse/styles/tokens.css` or a
spring in `src/clubhouse/lib/motion.ts`. No new curves, no overshoot, no
staggers, no count-ups (kit rules, `lib/motion.ts:3-24`, `AGENTS.md:22-23`).

| Moment | What moves | Token / spring | Notes |
| -------- | ------------ | ---------------- | ------- |
| Open | Sheet drops from under the top bar | `--ch-motion-sheet-in` (520ms, `--ch-ease-ios`) | As today (`REVEAL_IN`, Bell.tsx:79-105). Page scales to 0.94 on the same curve; scrim fades over `--ch-dur-quick`. Content arrives with the sheet, all at once. |
| Close | Sheet rises out | `--ch-motion-sheet-out` (280ms, ease-out) | As today. A fling closes on `chSpring('smooth')` at the throw's speed. |
| Drag up | Sheet follows the finger | `useSheetDrag`, `CH_SHEET` commit 0.25 / 0.4 | As today. |
| Press | Briefing card, buttons, rows | `useChPress`, scale 0.97, `--ch-motion-press-in` / `-out` | |
| List to Focus | Briefing card and list fade out, focus view rises 8px and fades in | out `--ch-motion-popup-out` (110ms); in `--ch-dur-base` (260ms) on `--ch-ease-ios` | One step, no sequence. |
| Focus to List | Reverse of the above | same | |
| Mark read (card) | Card leaves left by its width, rotates up to -14°, fades | `--ch-motion-sheet-out` timing (280ms, ease-out); throws use `chSpring('gesture')` velocity | |
| Keep until tomorrow | Card leaves right, mirror of the above | same | |
| Next card | Arrives from the first depth edge: rises 8px, fades in | `chSpring('settle')` (visualDuration 0.26) | The two edges behind move up one step on the same spring. |
| Progress bar | Fill width | `--ch-dur-marks` (360ms) on `--ch-ease-ios` | |
| Row leaves New | Remove from the list | `ListPresence`: scale 0.96 over quick, neighbours close over base | Kit-only path for list insert/remove. |
| Swipe row | Row follows finger; commits past 34% or 650 px/s | `SwipeRow`; settle on `chSpring('smooth')` | As today. |
| Badge change | Number swaps in place | none | No bump (the prototype's small bump is dropped in the build). |
| Toasts | Kit `Toast` | kit defaults | |

## Reduce Motion and Animations off

- Mode comes from `useChMotionMode()` (`full | fade | off`), as today.
- `fade` (OS Reduce Motion, or app Animations off resolved to fade by the kit):
  every travelling move above becomes the 180ms ease-out fade (`chFade`); cards
  cross-fade instead of flying; the sheet fades in place. Swipes still work but
  the card fades out instead of travelling.
- `off` (`[data-motion='off']`): everything is instant.

## Focus card motion (Dec 13 craft pass)

| Moment | What moves | Timing |
| -------- | ----------- | -------- |
| Drag | Card follows the finger 1:1 horizontally, rotates up to 4° at 160px. A full-card wash in the action's colour fades in up to 50% opacity. | live |
| Arm | Past 110px the wash turns solid and its label shows ("Mark read" left, "Until tomorrow" right); one light haptic where available. | `--ch-dur-quick` |
| Commit | Release past 110px, or past 40px at more than 650 px/s. Card flies out along the throw. | 280ms after a 120ms stamp hold, `--ch-ease-release` |
| Cancel | Spring back to centre, wash fades. | `--ch-dur-release` spring |
| Next card | The first peek rises and scales from .96 to 1; the second peek moves up a step. | `--ch-dur-base` (260ms) |
| Progress | The current segment fills. | `--ch-dur-marks` (360ms) |
| Button press | Same commit as a swipe, without the drag: stamp shows, then fly-out. | as Commit |
| Done | Ring segments draw (green read, gold kept), then the check strokes in. Segments draw together, not staggered. | `--ch-dur-reveal` (520ms) |

Reduce Motion: no drag rotation or fly-out; the card cross-fades to the next in
180ms; the ring shows drawn. Still banned everywhere: count-ups, staggers,
overshoot, shimmer.

## More: the card grows into the full view (Dec 13)

| Moment | What moves | Timing |
| -------- | ----------- | -------- |
| Open | Panel takes the card's place; its clip grows from the card's height to the full content height, top and sides fixed. Scrim fades in. | 420ms, `--ch-ease` (iOS-like ease-out) |
| Drag down | Panel follows the finger 1:1 and scales down slightly (1 - dy/2400); scrim fades with distance. | live |
| Close | Clip shrinks back to the card's height while the scrim fades; the card shows again. | 340ms |
| Act inside | Close as above, then the card leaves as a swipe would. | 340ms + 400ms |

Reduce Motion: the panel and scrim cross-fade in 180ms; no grow or scale.
