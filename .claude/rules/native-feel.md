---
paths:
  - "ios/**"
  - "src/lib/native/**"
  - "src/components/**"
  - "src/clubhouse/**"
---

# What "native, premium, airy" means here

## Haptics: punctuation, never narration

The map is `CH_HAPTICS` in `src/clubhouse/lib/haptics.ts` (held by `src/clubhouse/__tests__/motion-haptics.test.ts`). Where this table and the code disagree, the code wins: fix this table.

| Event | Name | Native pattern |
| --- | --- | --- |
| A committing primary key with no outcome haptic after it (opt in: `feel="press"`) | `press` | light impact |
| Picker, segment, switch, choice or checkbox value changes | `select` | selection |
| Slider, chart or timeline scrub: `start` as the finger lands, `step` per detent, `end` | `hapticScrub` | selection, at most 12 a second; a one-shot `select` stays silent while it runs (600 ms after its last step, or until `end`) |
| A threshold crossed mid-gesture (pull-to-refresh trigger, a swipe arming, a stepper's end) | `threshold` | rigid impact 0.75 |
| A long press lifting a menu or peek; a drag picked up | `lift` | heavy impact 0.6 |
| A drag snapping to a detent, slot or end stop (a sheet's other detent, a slider's end, a calendar drop) | `snap` | rigid impact 0.5 |
| A sheet dragged shut | `settle` | soft impact 0.8 |
| A dragged item dropped, a shot logged, a destructive action confirmed (on its confirm or as its write lands, never as the question opens) | `commit` | medium impact |
| A write the person made that landed | `success` | notification success |
| A write refused (offline, or turned down before it was sent) | `warning` | notification warning |
| A write the person made that failed | `error` | notification error |
| Signature: a hole saved with the ball holed | `holed` | Core Haptics pattern; `success` where signatures are off or the binary predates them |
| Signature: a round posted | `posted` | Core Haptics pattern; `success` where signatures are off or the binary predates them |

Never fire on scroll, on every frame, for navigation or for passive updates. Haptics are never the only feedback. Honour the in-app Haptics switch (`areHapticsEnabled`); iOS applies its own System Haptics switch itself, and no API reads it. Wake the generator on touch down with `hapticPrepare(kind)` (`src/clubhouse/lib/haptic-prepare.ts`).

## Motion

- Springs, not durations: standard `response 0.35, dampingFraction 0.86`; snappy `0.25, 0.9`; playful (rare) `0.45, 0.7`.
- Everything interruptible. A tap during a transition redirects it; it never queues.
- Move with the finger: sheets, back-swipe and menus track the touch 1:1 and keep the release velocity.
- With Reduce Motion on, replace movement with a short cross-fade. Never remove feedback entirely.
- Use the system zoom transition for detail views (`matchedTransitionSource` with `navigationTransition(.zoom)`, iOS 18+).
- Budget: one signature motion per screen. If two things move, one of them is wrong.

## Material and space

- Glass for controls that float above content (tab bar, toolbars, floating actions, sheets' chrome). Never for cards, rows or text blocks. Never glass on glass: group neighbours in one `GlassEffectContainer`.
- Glass needs something to refract. Over a flat colour it looks like a grey rectangle; give the content layer depth or drop the glass.
- Airy means fewer boxes: separate with space (multiples of 4, base 8), then weight, then colour, then a hairline. Use a card only when the content is a draggable or tappable object.
- Large titles on top-level screens, inline on pushed screens. Content scrolls under the bars with `scrollEdgeEffectStyle(.soft)`.
- Type is SF with Dynamic Type through the largest accessibility size. Tabular figures for scores and stats. Layouts reflow at AX sizes; they never truncate numbers.
- Icons are SF Symbols (version 7), with the symbol effect that matches the meaning (bounce for confirmation, variable colour for progress).

## System integration is part of the feel

Notifications are grouped by thread with actions and a hero image. Live Activity for an active round or game. Widgets and Lock Screen controls for the one thing people check most. App Intents and Spotlight for "start a round" and "open roster". Badges mean unread work, nothing else.
