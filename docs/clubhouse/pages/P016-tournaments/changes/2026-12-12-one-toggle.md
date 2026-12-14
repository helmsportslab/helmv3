# P016 — Changelog

## 2026-12-12 — Event sections and Compare groups are the one toggle

```text
Design package: Clubhouse issues lane ch-design-system (#2918, #2919)
PR/commit: agent/ch-design-system
Contract IDs: none
Actions: none
Data impact: none
Held items: none
```

### Changed

- `EventDesk.tsx`: the sections are `ui/Segmented` in its tab-list form, not
  text tabs with a 2px underline (#2918). Six sections run past a phone, so the
  well sits in the edge-fading scroller.
- `Compare.tsx`: the metric groups are `ui/Segmented` (sm, tab list), not tinted
  chips in a hairline well.

### Why

- DESIGN_LANGUAGE §9: one toggle; keyboard is one Tab stop and the arrows.

### Verification

- `tournaments-desk.test.tsx` (the phone case now finds the tab list as `.ch-seg`
  inside the scroller) and `tournaments-compare.test.tsx` pass.
