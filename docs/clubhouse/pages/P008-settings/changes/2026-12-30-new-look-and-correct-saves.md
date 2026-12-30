---
title: P008 coach Home's look, and saves that keep the choice
---

## 2026-12-30 — Coach Home's look, and saves that keep the choice

```text
Design package: screen refresh (docs/clubhouse/SCREEN-RECIPE.md)
PR/commit:      claude/screen-refresh-settings
Contract IDs:   CH-8002, CH-8110, CH-8115, CH-8201 to CH-8219, CH-8320 (words)
Actions:        none new
Data impact:    new saves only; no stored value is changed
Held items:     none
```

### Look (coach and player, desktop and iPhone)

- The head is coach Home's: title 34, no canopy, no rule. Cards are `Tile` with
  a white head, corner 16, 16 apart on desktop and 12 on iPhone.
- iPhone groups are the same card. A notice in an opened section is a card.
- Pop-ups take the large head.
- The loading page is the finished page with its words missing: titles, lines
  and the section list are there, within 2 px of the loaded heights
  (`skeleton-shape.ts`, held to the page by `settings-loading-shape.test.tsx`).
- The coaching staff's card holds its place while it reads.
- At large text a row's value wraps between words, never inside one.

### Saves

- State takes a name or a code: Nevada saves as NV, not NE.
- A form sends only what changed on it.
- A CoachHelm update is never saved over choices that could not be read.
- A saved handicap out of range can be corrected, and stops nothing else.
- The save bar says Fix the marked field; the field says what is wrong.
- Try again after a newer choice keeps the newer one.
- A save with no answer says it may have saved.
- Save with a wrong field moves to that field, on both sizes.
- iPhone rows say Saved.
- Clear on the course location asks first (CTL-P008-132, 133).
- A photo over the limit is made smaller on the device.
- An assistant never sees the staff invite, even for a moment.
- Failed staff and requests use the shared notice on iPhone (CTL-P008-078 and
  126 are gone).
