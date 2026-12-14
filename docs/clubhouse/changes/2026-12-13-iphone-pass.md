# Large text in fixed frames, and key heights

## 2026-12-13 — Large text in fixed frames, and key heights

```text
Design package: none (signed-in iPhone 18 Pro passes, 12 Dec 2026)
PR/commit:      #2978 (chore/ios-automation-kit)
Contract IDs:   none new
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- `styles/tokens.css`: the week strip's days, CoachHelm's This week tiles,
  Roster's figure label and a pinned face's bubble keep the capped type scale,
  so at the largest sizes they no longer collide or cut off.
- `styles/ui.css`: keys are their size or their label's line plus padding,
  whichever is taller, so a label never fills a key at the largest text size.
  At default sizes nothing moves.

### Why

- Signed-in iPhone 18 Pro passes at default and the largest text sizes.

### Verification

- Simulator screenshots in light, dark and the largest text size.
