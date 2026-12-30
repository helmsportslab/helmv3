# P001 Shell changes

## 2026-12-23 — The top bar marks the crumb that names the team

```text
Design package: none (owner report: the team name was cut off on a desktop)
PR/commit:      agent/hub-header-team-name
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- `shell/TopBar.tsx`: the crumb that reads the team's name is marked `is-team`,
  so the bar can keep that trail at its full width. The styles are logged in
  `docs/clubhouse/changes/2026-12-23-team-names-whole.md`.

### Verification

- `shell/__tests__/top-bar-phone-groups.test.tsx`.
