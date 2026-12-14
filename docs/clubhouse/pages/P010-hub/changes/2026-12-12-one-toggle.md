# P010 — Changelog

## 2026-12-12 — Send to and Getting there are the one toggle

```text
Design package: Clubhouse issues lane ch-design-system (#2918, #2919)
PR/commit: agent/ch-design-system
Contract IDs: none
Actions: none
Data impact: none
Held items: none
```

### Changed

- `hub/sheets.tsx`, `hub/trip-edit.tsx`: New announcement's "Send to" and Plan a
  trip's and Edit trip's "Getting there" are `ui/Segmented` (`block`), not
  separate capsules that turned solid green (#2918). The travelers' key says
  "Travelers · N" so three keys fit a phone's row; VoiceOver reads the trip's
  name with it. `hub.css` drops `.ch-hb-aud`.

### Why

- DESIGN_LANGUAGE §9: one toggle replaces every other single-choice family.

### Verification

- `hub.test.tsx`, `hub-trip-manage.test.tsx` pass; WebKit 402 and Chromium 1440
  pictures in `~/helm-audit-runs/2026-12-12-clubhouse-fixes/ch-design-system/`.
