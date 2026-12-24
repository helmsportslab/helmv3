# Changelog

## 2026-12-19 — The team's time zone is read once per request

```text
Design package: none (performance fix, Sentry N+1 1G6)
PR/commit:      agent/home-team-zone-memo
Contract IDs:   none
Actions:        none
Data impact:    none (the same read, shared; no migration, no write)
Held items:     none
```

### Changed

- `data/team-timezone.ts` reads `golf_team_settings.timezone` once per
  request. The shell, the home clock, the season's start and the player's
  themes shared six reads of it on a Home load; they now share one. Each still
  falls back to Eastern as before when the read fails or the value is not a
  zone. A server action or a test, outside a render, reads as before.
