# P007 — Changelog

## 2026-12-22 — New announcement draws its switches at once

```text
Design package: docs/clubhouse/changes/2026-12-22-one-look-any-sheet-order.md
PR/commit:      agent/ask-maximize
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- On a computer, "Urgent" and "Ask players to acknowledge" show their switches
  as soon as the form opens. They were bare words until Calendar's sheet
  arrived, about 5 seconds after the page opened.
- The dimming of a menu item that is off moved to `controls.css`. Messages
  looks the same.

### Verification

- `src/clubhouse/__tests__/sheet-reach.test.ts`.
