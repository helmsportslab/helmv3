---
paths:
  - "ios/**"
  - "src/lib/native/**"
  - "src/components/**"
---

# What "native, premium, airy" means here

## Haptics: punctuation, never narration

| Event | Name | Native pattern |
| --- | --- | --- |
| Button press confirmed | `tap` | light impact |
| Picker, segment or stepper value changes | `select` | selection |
| Switch flipped | `toggle` | soft impact |
| Drag settles into place | `snap` | rigid impact |
| Slider or timeline detent | `scrub` | selection, rate-limited to 12 per second |
| Pull-to-refresh passes its threshold | `pullRelease` | medium impact |
| Save succeeded | `success` | notification success |
| Recoverable problem | `warning` | notification warning |
| Failure | `error` | notification error |
| Irreversible action confirmed | `destructive` | heavy impact |

Never fire on scroll, on every frame, or for passive updates. Haptics are never the only feedback. Check `UIAccessibility` and the system haptics setting; stay silent when off.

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
