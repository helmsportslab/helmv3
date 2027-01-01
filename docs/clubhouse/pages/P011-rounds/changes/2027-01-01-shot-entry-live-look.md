# P011: Shot entry keeps the live look

## 2027-01-01: New round and shot entry are drawn as in the live app

```text
Design package: Nick's pick, 1 Jan 2027: "Live look, keep the newer fixes". Reference: release 374272ae1
PR/commit:      claude/shot-entry-live-look
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- On New round, a round being scored and Saved on this device: the raised card
  with its gray edge and 14 px corners, the
  tan page, green title bands, the course on its own card in the bottom bar, and
  pop-ups that dim the page behind them
  without blurring it. Day and night, phone and desktop.
- `styles/shot-entry.css` holds those values for a frame marked `data-ch-entry`,
  their colors named `--ch-entry-*` in
  `tokens.css`. A shared value can change now without changing shot entry.
- The copy of a page that slides or fades away carries the mark too, and the
  iPhone date sheet opens inside the page's
  frame, so both keep the look.
- On a desk the redesign's light paper fades off the tan as New round opens.

### Kept from the newer app

- Quick distances, the Driver or Non-driver question on a tee penalty, "You'll
  be hitting 3.", the hole and shot in the
  penalty title, saving offline, and all 18 holes drawn on a new round's card
  before a course is picked.
- At night, the brighter switch and loading bars and the dark press. They were
  contrast fixes.
- The sidebar, top bar, bell and menu: they belong to the app, not to shot
  entry.

### Verification

- `styles/__tests__/shot-entry-look.test.ts`,
  `__tests__/route-frame-own-tokens.test.tsx`,
  `lib/__tests__/page-layer-scope.test.tsx` and the sheet's host in
  `__tests__/date-time-fields.test.tsx`.
- Every step pictured beside release 374272ae1 on a production build, iPhone at
  393 px.
