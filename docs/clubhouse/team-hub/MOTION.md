# Team Hub "Next up": motion

One curve everywhere: `CH_EASE_IOS` `[0.32, 0.72, 0, 1]` (`--ch-ease-ios`). No
bounce, no overshoot. Three modes from `useChMotionMode()`: **full**, **fade**
(Reduce Motion: 180ms opacity only, `--ch-dur-crossfade-rm`), **off**
(Animations off: at once).

**Owner decision, 2026-12-13 (same as the section menu, 2026-12-12).** Nick
asked for the in-tab card cascade (§3) and the count-ups (§4) although
`lib/motion.ts` and the motion rules ban staggers and counting numbers. Keep
them. The builder adds them as **named exceptions** in `lib/motion.ts`
(`CH_HUB_CASCADE`, `CH_HUB_COUNT`) beside the section menu's, with a comment
citing this file, so the ban stays in force everywhere else. Both are off in
fade and off modes.

## 1. Tab indicator (the thumb)

| Motion | Trigger | Full | Token | Fade | Off |
| -------- | --------- | ------ | ------- | ------ | ----- |
| Thumb travel | Tab pressed or arrow key | Place the thumb under the old tab with no transition, force a reflow, then animate `transform` and `width` to the new tab: 340ms | `--ch-hub-thumb-dur` (proposed, 340ms), `--ch-ease-ios` | Thumb fades in at the new tab over 180ms | Jumps |
| Label colour | same | 220ms colour | `--ch-hub-label-dur` (proposed) | 180ms | at once |
| Press | pointer down | scale .97, 110ms | `PRESS_SCALE`, `--ch-dur-press` | none | none |

Thumb moves in the press frame; the panel renders after (`Segmented`'s
`redraws`, so a heavy tab can't hold it back).

## 2. Panel swap

| Motion | Full | Token | Fade | Off |
| -------- | ------ | ------- | ------ | ----- |
| Incoming panel | from `translateX(14px × dir)`, opacity 0 → 1, 280ms. `dir` = +1 when the new tab is right of the old, -1 when left | `--ch-hub-pane-dx` 14px, `--ch-dur-release` 280ms | opacity 0 → 1, 180ms | at once |
| Outgoing panel | opacity 1 → 0 and `translateX(-6px × dir)`, 180ms; hidden from AT and focus at once | `--ch-dur-quick` | opacity, 180ms | at once |
| Height | Frame takes the new height at once; what sits below glides by FLIP on base (260ms), as `Swap` does | `--ch-dur-base` | none | none |
| Scroll | Restore the tab's remembered scroll before the first frame of the incoming panel | — | — | — |

Implementation: `<Swap swapKey={tab} kind="slide" dir={dir}>`. Today's `slide`
travels 12px on the settle spring; this asks for 14px on the iOS tween. Either
widen `SLIDE` with a `distance` and `tween` option or accept 12px and the spring
(OPEN-DECISIONS #4). Only the tab switch changes; every other `Swap` keeps
`settle`.

## 3. In-tab cascade (exception)

| Motion | Full | Token | Fade / Off |
| ------ | ---- | ----- | ---------- |
| Cards enter | Each card (`.ch-hub-step`, order in `--i`) rises from `translateY(10px)` with opacity 0 → 1, 460ms, starting 60ms after the panel, 40ms apart, at most 8 steps (card 9 onward shares step 8) | `--ch-hub-cascade-start` 60ms, `--ch-hub-cascade-step` 40ms, `--ch-hub-cascade-dur` 460ms | none: cards are simply there with the panel |
| When | On a tab switch and on first paint after loading. Not on a refresh, a Try again that succeeds on one card (that card alone rises), or a return within the same tab | — | — |

## 4. Count-ups (exception)

| Motion | Full | Token | Fade / Off |
| -------- | ------ | ------- | ------------ |
| Entrance | 0 → value over 520ms when the tab opens, timed with the card's cascade step | `--ch-dur-reveal` 520ms | final value at once |
| Change | old → new over 360ms when the value changes in place (acknowledge, tick, delete) | `--ch-dur-marks` 360ms | at once |
| Easing | Solved on `CH_EASE_IOS` (a cubic-bezier solver, not a linear tick), rounded to whole numbers, tabular figures so nothing shifts | — | — |
| Where | Waiting on figures, read margin "X of 10", Tasks board figures, Travelers "8 of 10", countdown days | — | — |
| A11y | The element carries the final value in `aria-label` from the first frame; the counting text is `aria-hidden` | — | — |

`DigitRoll` (rolling digit columns) stays for the season figures elsewhere; Team
Hub's figures count (Nick's word). See `components/use-count-up.ts`.

## 5. List changes

| Motion | Trigger | Full | Fade | Off |
| -------- | --------- | ------ | ------ | ----- |
| Row leaves | Got it, a reply, a task ticked, delete confirmed | 280ms: `translateX(-14px)`, opacity → 0, `max-height` → 0, padding → 0 together; siblings close up by FLIP on base (260ms) | opacity 180ms, then removed | removed |
| Row arrives | Undo, upload done, a new post | `max-height` 0 → natural over 260ms, then opacity and `translateY(6px → 0)` over 180ms | opacity 180ms | at once |
| Got it → Acknowledged | press | label crossfades (quick), button fills forest, scale 1 → 1.06 → 1 over 300ms on the iOS curve (no overshoot past 1.06), then the row leaves after 600ms | crossfade only | at once |
| Expand a row | chevron or row press | height by `grid-template-rows: 0fr → 1fr` over 260ms, chevron rotates 90° | 180ms fade of the content | at once |
| Toast with Undo | tick | as today's `Notices` (rises 8px, 260ms; holds 4s) | as today | as today |

## 6. Menus, sheets, skeletons

| Motion | Full | Fade | Off |
| -------- | ------ | ------ | ----- |
| ⋯ menu | scale .94 → 1 and opacity from the top right, 220ms; closes 140ms | 180ms | at once |
| Confirm sheet, New announcement, Plan a trip, Assign a task | unchanged (`CH_SHEET`) | unchanged | unchanged |
| Skeleton | shimmer: a 30% band crosses in 1.6s, linear, infinite | opacity .55 ↔ 1 pulse, 1.6s | static |
| Drop zone | edge colour 140ms on drag enter / leave | same | at once |
| Upload bar | width by `transform: scaleX`, linear with progress | same | same |

## 7. Values in one place

| Name | Value | Exists today? |
| ------ | ------- | --------------- |
| `--ch-ease-ios` | cubic-bezier(.32,.72,0,1) | yes |
| `--ch-dur-press` / `quick` / `base` / `release` / `marks` / `reveal` | 110 / 180 / 260 / 280 / 360 / 520ms | yes |
| `--ch-dur-crossfade-rm` | 180ms | yes |
| `--ch-hub-thumb-dur` | 340ms | proposed |
| `--ch-hub-label-dur` | 220ms | proposed |
| `--ch-hub-pane-dx` | 14px | proposed |
| `--ch-hub-cascade-start` / `step` / `dur` / `max` | 60ms / 40ms / 460ms / 8 | proposed (exception) |
| `--ch-hub-menu-in` / `out` | 220 / 140ms | proposed |

## 8. The board of score slips (RD-003, option C)

This replaces sections 1 to 3 (the thumb, the panel swap and the in-tab
cascade) for the page: they have nothing left to move. The numbers are
`CH_HUB_SLIPS` in `lib/motion.ts`. Only transform, opacity and clip-path move.
In **fade** every row below is one 180 ms crossfade; in **off** each lands on
its final frame.

| Motion | Trigger | Full | Notes |
| -------- | --------- | ------ | ------- |
| Tiles | First view of the session | On screen from the first frame: nothing is hidden and revealed in steps (AGENTS.md: no first-paint stagger; Nick, 23 Dec 2026) | The greens, meters and papers are in place too |
| Counts | First view of the session | Run from 0 to the value, starting 150 + 35 x i + 120 ms after mount for tile i (held at six steps), 520ms ease-out | `HubFigure`; never on a revisit or over server HTML |
| Press | pointer down | scale .97 in 110ms, back in 280ms | Reduce Motion: pressed tint, no scale |
| Open | Tile pressed | The workspace grows from the tile's own box (clip-path, the tile's radius to the full area), 520ms iOS curve; the tile's face fades over the first 180ms; the scrim fades in over 260ms | Desktop clamps the tile's box into the panel |
| Rise inside | with the open | Title, line and rows rise 10px from +120ms, 40ms apart, 260ms each, at most eight | |
| Back | Close, Esc, scrim, Back | Shrinks to the tile over 312ms, its face fading from 156ms; the scrim fades with it | Phone edge swipe slides off instead, no shrink |
| Back, no tile | tile moved, breakpoint changed | One 180ms fade | |
| Deep link | `?tab=` | The workspace at once, with a 180ms fade | |

Interruptions: a scroll, a press or new data finishes what is moving. Back
while it opens reverses the grow over the share of the 312ms that is left. A
second tile press waits for the settle. Leaving the page cancels everything.
Focus goes to the title on open and back to the tile on settle.

The arrival and the workspace are Web Animations, not `motion/react`
components, because they animate over server-drawn tiles and a native dialog.
