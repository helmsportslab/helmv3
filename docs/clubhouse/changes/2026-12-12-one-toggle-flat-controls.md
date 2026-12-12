# Shared pieces — Changelog

## 2026-12-12 — One toggle everywhere; flat danger key, slider thumb, Inset well and avatar

```text
Design package: Clubhouse issues lane ch-design-system (#2918, #2919)
PR/commit: agent/ch-design-system
Contract IDs: none
Actions: none
Data impact: none
Held items: none
```

### Changed

- `ui/Segmented.tsx`: `value` may be `null` (a form field with no answer): no
  thumb, and the first available option holds the one Tab stop.
- `ui/SpanSwitch.tsx` deleted: no screen used it (#2918).
- `tokens.css`, `controls.css`: the danger key is one solid fill
  (`--ch-danger-bg`, hover `--ch-danger-bg-hover`) with its ring and cast, no
  gradient and no white top light, and has a night value (#2919). White words
  6.7:1 by day and 7.7:1 at night. `--ch-danger-fill-top`, `-bottom` and
  `--ch-danger-hover` are gone.
- The slider thumb is a flat disc (`--ch-slider-thumb-bg`, the switch thumb's
  shadow), not a white gradient bead with a rim.
- `ui.css`: `Inset` is `--ch-bg-subtle` with a hairline in both themes (no
  literal beige, no white lip); the avatar coin and the year coin lose their
  white inset rims; the ink key is solid.
- Tests: `ui/__tests__/one-toggle-roles.test.ts` (no hand-built tab list; radio
  groups named file by file), `styles/__tests__/lit-rims.test.ts` (no gradient
  key, no lit rim on these controls, white rims per sheet may only fall);
  `SELECTED_PAINTS` and the raw-colour baseline lowered.

### Why

- DESIGN_LANGUAGE law 2, §3, §4 ("No lit inset rim"), §9 and §10.
