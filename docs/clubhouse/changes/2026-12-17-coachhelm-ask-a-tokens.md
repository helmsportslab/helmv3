# Clubhouse change

## 2026-12-17 — Option A palette and type tokens for CoachHelm Ask

```text
Design package: docs/clubhouse/coachhelm-ask (option A, BUILD step 1)
PR/commit:      agent/coachhelm-ask-1-shell
Contract IDs:   none new
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- `styles/tokens.css`: `--ch-ask-a-*` colours (21, each with a dark value
  except the ink on green fill) and tracking, `--ch-type-ask-*` type, and
  `--ch-radius-askcomposer`, `--ch-radius-askbubble` and
  `--ch-radius-askblock`. The names are new, so no existing token changes
  (the bubble's tail reuses `--ch-radius-tail`). Only
  `styles/coachhelm-ask-a.css` reads them, and only under `.ch-ask-a`, so no
  other page changes.
- `design/refresh/DESIGN_LANGUAGE.md`: token tables regenerated.

### Why

- CoachHelm Ask option A's palette lives in the token file like every other
  hex; a test keeps the tokens scoped to the Ask.

### Verification

- `coachhelm-ask-a-wiring.test.tsx`; `npm run clubhouse:css`.
