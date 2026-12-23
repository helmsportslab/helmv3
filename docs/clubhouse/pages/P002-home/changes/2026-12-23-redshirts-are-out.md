# P002 — Changelog

## 2026-12-23 — Redshirts are out

```text
PR/commit:      agent/people-database
Actions:        none
Data impact:    reads golf_team_members.redshirt (held file 20261223210000)
Held items:     that file; until it is applied nobody reads as a redshirt
```

### Changed

- A player marked a redshirt on Roster reads as one on the coach's Home, as an
  injured or away player does.
