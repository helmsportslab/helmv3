# Section menu: motion spec

Every value is an existing token from `styles/tokens.css` / `lib/motion.ts`
unless marked **new**. Nick picked the **Slide** entrance on 2026-12-12 (over
Morph and Recede, which stay in the prototype only for comparison).

Three modes, read with `useChMotionMode()` (`lib/reduced-motion.ts`):

- **full**: as below.
- **reduced** (iOS Reduce Motion, or the in-app setting): nothing moves; things
  fade over `--ch-dur-crossfade-rm` (180 ms, linear).
- **off** (`html[data-motion='off']`): every change is instant.

## 1. Open and close

| Motion | Trigger | Full | Duration / easing token | Reduced | Prototype value (for reference) |
| -------- | --------- | ------ | ------------------------- | --------- | --------------------------------- |
| Panel in | Tap menu button | `translateX(-100%)` → `0` | `--ch-dur-reveal` 520 ms, `--ch-ease-ios` | opacity 0 → 1, 180 ms | 460 ms, same curve |
| Panel out | Tap X, Escape, tap page edge, route change | `0` → `translateX(-100%)` | `--ch-dur-release` 280 ms, `--ch-ease-io` | opacity 1 → 0, 180 ms | 300 ms, cubic-bezier(.4,0,.6,1) |
| Page behind, in | With panel in | `translateX(24%)`, `scale(0.965)`, `filter: brightness(0.9)` | same as panel in | no transform; dim only: brightness 0.9 over 180 ms | 96 px on a 402 pt screen |
| Page behind, out | With panel out | back to identity | same as panel out | brightness back over 180 ms | — |
| Panel content (cascade) | With panel in | each card (Up next, then the tiles left to right, top to bottom, then the list group) starts 16 px further left and transparent, and slides into place one after another | each card `--ch-dur-reveal` 520 ms, `--ch-ease-ios`; delay `--ch-menu-cascade-start` 150 ms + index × `--ch-menu-cascade-step` 35 ms | no movement, no delay: everything rides the panel's 180 ms fade | as the prototype |
| Content out | With panel out | opacity to 0 over `--ch-dur-press` 110 ms, no movement | `--ch-ease-out` | — | 120 ms |
| Menu lines → X | Open / close | top and bottom lines rotate ±45° and meet, middle line fades | `--ch-dur-base` 260 ms, `--ch-ease-ios` | instant swap | same |

**Owner decision, 2026-12-12 ("Restore and push"):** the cascade and the
count-up (below) are kept although `lib/motion.ts` bans routine staggers and
count-ups and `src/clubhouse/AGENTS.md` asks for no first-paint stagger. When
this is built, add both to `lib/motion.ts` as named exceptions for the section
menu only, citing this decision, so the clubhouse check does not flag them and
no other surface copies them. Reduce Motion still gets fades only.

The page behind uses the same draw-back idea as `PhoneUnderlay` (a pushed screen
draws the page back 30% and dims it), mirrored, so the two gestures feel like
one family.

## 2. Gesture: swipe the panel closed

Use `lib/sheet-drag.ts` thresholds, turned on their side.

| Phase | Rule | Token |
| ------- | ------ | ------- |
| Start | A horizontal pan that starts inside the open panel and moves 6 px left before it moves 6 px vertically. Vertical first = scroll. | **new** `--ch-menu-drag-slop: 6px` |
| Follow | Panel moves 1:1 with the finger. Page behind moves `24% + dx × 0.24`, keeping its scale. No transitions while dragging. | — |
| Past open (dragging right) | Rubber band. | `CH_RUBBER_BAND` 0.55 |
| Commit | Release with travel ≥ 25% of panel width, or velocity ≥ 0.4 px/ms leftward. | `CH_SHEET.commitFraction` 0.25, `CH_SHEET.commitVelocity` 0.4 |
| Commit animation | Out from where it is, carrying the finger's velocity. | `chSpringCurve('settle', { velocity })` |
| Cancel | Spring back to open. | `chSpringCurve('settle')`, `--ch-dur-spring-settle` 260 ms |
| Reduced | No follow; a committed swipe fades out over 180 ms, a short one does nothing. | — |

Opening with an edge swipe is **not** proposed: the left edge belongs to the iOS
back gesture (`shell/edge-swipe.ts`, `use-edge-swipe.ts`). See OPEN-DECISIONS #4.

## 3. Inside the menu

| Motion | Trigger | Full | Token | Reduced |
| -------- | --------- | ------ | ------- | --------- |
| Press down | Pointer down on tile, card, row, dock button | tile/card `scale(PRESS_SCALE)` (0.97, `lib/press.ts`; the prototype used 0.98) + surface to `--ch-ink-press` mix; row background to `--ch-bg-selected` | `--ch-dur-press` 110 ms, `--ch-ease-out` (via `lib/press.ts`) | tint only, no scale |
| Press release | Pointer up / cancel | back to rest | `--ch-dur-release` 280 ms, `--ch-ease-ios` | tint back |
| Badge arrival | A badge appears or its count rises **while the menu is open** | `scale(0.55)` → `1`, opacity 0 → 1, no overshoot | `--ch-dur-marks` 360 ms, `chSpringCurve('pop')` | fade 180 ms |
| Badge on open | Menu opens with a badge already there | none: drawn on the first frame | — | — |
| Figure count-up on open | Menu opens, tile figures that are plain numbers (`73.4`, `8`, `1`) | each counts up from 0 (whole numbers) or from 90% of its value (decimals, so `73.4` rises from `66.1`), keeping its decimal places and tabular width | `--ch-dur-reveal` 520 ms, `--ch-ease-out`; delay `--ch-menu-countup-start` 120 ms + tile index × 35 ms | none: the value is drawn at once |
| Figure change | A tile figure changes while open (a new insight lands, a round posts) | changed digits roll with `ui/DigitRoll.tsx` | the release beat (DigitRoll's own) | swap |
| Countdown tick | Each second under 10 min, each minute otherwise | the changed digits roll up: `translateY(45%)` → `0` | `--ch-dur-marks` 360 ms, `--ch-ease-out` | swap, no roll |
| More expands | Tap More | folded rows open with height 0 → auto, rows rise 8 px | `--ch-dur-base` 260 ms, `--ch-ease-ios` | rows fade in, 180 ms |
| Menu-button dot | Something inside becomes badged while the menu is shut | dot pops as Badge arrival | as above | fade |

**Not used, on purpose:** gloss or sheen sweeps, blur that changes over time,
any bounce.

## 4. Tokens to add

Only names that do not exist today. Everything else above is already in
`tokens.css`.

```css
/* tokens-proposed.css: the section menu's motion, in the light block (themes don't change motion) */
--ch-menu-in-dur: var(--ch-dur-reveal);
--ch-menu-in-ease: var(--ch-ease-ios);
--ch-menu-out-dur: var(--ch-dur-release);
--ch-menu-out-ease: var(--ch-ease-io);
--ch-menu-page-shift: 24%;
--ch-menu-page-scale: 0.965;
--ch-menu-page-dim: 0.9;
--ch-menu-content-lead: 16px;
--ch-menu-cascade-start: 150ms;
--ch-menu-cascade-step: 35ms;
--ch-menu-countup-start: 120ms;
--ch-menu-drag-slop: 6px;
--ch-menu-drag-page-follow: 0.24;
```

In TSX, durations come from `CH_DUR_MS` / `CH_SPRINGS` in `lib/motion.ts` (the
clubhouse check rejects literal durations in TSX).
