---
title: P008 cards hold their place, rows come and go smoothly
---

## 2026-12-31 — Cards hold their place, rows come and go smoothly

```text
Design package: full check of the redesign (screen refresh)
PR/commit:      claude/full-check-settings
Contract IDs:   CH-8216, CH-8320, CH-8601 (words)
Actions:        none
Data impact:    none
Held items:     none
```

### Loading

- Live rounds, During class and Course location drew nothing until their own
  read landed, then pushed the cards below down (231 px on Golf profile, 156 px
  on a player's Notifications). They now hold their place under their title
  (`waiting.tsx`), and the loading page shows them too.
- School calendar waits with one term's row, so a team with a term sees nothing
  move. Blocked people waits with one line, not two rows.

### Motion

- The two reminder times, a school term, a staff invite, an unblocked person
  and the "Check your inbox" note rise in and fade out, where they snapped.
- Making another staff invite keeps the code on screen until the new one takes
  its place. A refusal still clears it.
- Under Reduce Motion a desktop section fades in over 180 ms, as on iPhone.

### Look and words

- iPhone fields under a label (password, email, team code) are 44 px tall again;
  the row had squeezed them to 34.
- Live rounds that did not load uses the shared notice on iPhone (CTL-P008-127
  is gone).
- The course location says "about half a mile".
