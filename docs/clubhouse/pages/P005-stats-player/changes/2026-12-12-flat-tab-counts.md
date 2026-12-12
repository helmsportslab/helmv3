# P005 — Changelog

## 2026-12-12 — The printed profile's tab counts are plain ink

```text
Design package: Clubhouse issues lane ch-design-system (#2918, #2919)
PR/commit: agent/ch-design-system
Contract IDs: none
Actions: none
Data impact: none
Held items: none
```

### Changed

- `stats.css`: `.ch-tab-t__n` (drawn only on the printed profile) loses its
  pressed-in gradient lozenge and white lip; the count is plain secondary ink,
  the chosen tab's green (#2919).

### Verification

- `lit-rims.test.ts` passes.
