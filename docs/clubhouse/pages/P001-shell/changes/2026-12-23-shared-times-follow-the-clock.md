# P001 — Changelog

## 2026-12-23 — The section menu, a kept draft and the welcome follow the 12 or 24 hour choice

```text
Design package: none (Settings › Time format, settings-33)
PR/commit:      agent/school-calendar
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     not tried on a real iPhone
```

### Changed

- With 24 hours chosen in Settings, these still said 3:30 PM: the section
  menu's next event, its Calendar tile, a tee time and a trip's departure in
  it, "Draft kept on this device", and when you were last here on the welcome.
  All follow the choice, and change at once when it does.

### Verification

- `src/clubhouse/__tests__/shared-times-follow-the-clock.test.tsx` and the
  24-hour case in `src/clubhouse/shell/__tests__/menu-data.test.ts`.
- `shell/menu-data.ts`, `shell/quick-chat/earlier-today.ts` and
  `ui/DraftOffer.tsx` are off the waiting list.
