# P011: Shot entry's cards lie flat

## 2027-01-01: The raised card and its gray edge are gone

```text
Design package: Nick, 1 Jan 2027, on a picture of the penalty pop-up's cards
PR/commit:      claude/more-detail-2-shot-entry
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- Every card on New round, a round being scored and Saved on this device lies
  flat with a thin line and a faint shadow. The 7 px gray edge and the heavy
  shadow under it are gone, day and night.
- The penalty choices stand 12 px apart (6 px before). The scorecard's two
  tables stand 16 px apart (8 px before), and their line is drawn on every side.
- A penalty choice's empty circle is drawn in the control line's color, so it
  reads at 3:1 or better, day and night. With Increase Contrast on, the cards'
  line takes that color too.

### Kept

- The tan page, green title bands, 14 px corners, dimmed page behind pop-ups,
  layout, motion and every control.

### Verification

- `styles/__tests__/shot-entry-look.test.ts`.
- Every step pictured before and after on production builds, iPhone at 393 px,
  light and dark.
