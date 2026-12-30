# System

Proportions to check a screen against. The values themselves come from `--ch-*` tokens.

## Space and grid

- One spacing scale for every margin, gap and padding. One rhythm inside a section: heading to its lead is close, lead
  to content is about twice to three times that.
- Let a section grow with its content. Keep cards aligned within a row.
- Running text stays under about 64 characters a line.

## Type

- One calm scale, no giant words. One size per role. One line on the screen is clearly the largest.
- Supporting text sits in secondary ink with strong contrast; headings, figures and decision terms take full ink. Every
  text role is at least 4.5:1.
- Emphasise by contrast, not by coloured bars or marker highlights behind words.
- A number never breaks from its unit.

## Colour

- The interface stays mostly neutral. Colour marks the action, the selection and the meaning.
- Use one accent sparingly: the primary button, links, focus, the selected item. If everything is accented, nothing is.
- Panels on a dark ground stand a clear step off it (about 1.3:1). Never grey text on a grey panel.

## Radius and buttons

- Radii nest: an inner corner is the outer corner minus the gap between them.
- One filled button marks the main action in a view. Every secondary button shares one style.
- One screen shows one action once: hide the bar's copy while the same button is in view.

## Forms

- Every field has a visible label above it. A placeholder is never the label.
- Right field type, `autocomplete` and `inputmode`. 16px text on phone, so the browser never zooms. 44px tap targets.
- Check on submit, never while someone is still typing. Put the reason under the field that failed, name what to type,
  link it with `aria-describedby`, and move focus to the first failure.
- One status line, announced as it changes. A failure keeps everything typed.
- Show success only after the save really succeeded. The button names the action, and the confirmation repeats it.

## Access

- Every control has a name; an icon-only button gets an `aria-label`.
- Headings step down one level at a time. Tab order is reading order.
- Focus shows at once, does not animate, and is never hidden under a fixed bar.
- A toggle says its state (`aria-expanded`, `aria-pressed`, `aria-selected`).
