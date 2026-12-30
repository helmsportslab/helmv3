# P013 — Changelog

## 2026-12-23 — The team’s own day, and a plainer line when the cause is unknown

```text
Design package: docs/clubhouse/pages/P013-coachhelm
PR/commit:      agent/every-page-b (#3177)
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- A read whose window is still open ends on the team's today. It used the UTC day,
  which is already tomorrow each evening in the US.
- A task CoachHelm drafts counts its due day from the reader's own today.
- When the rounds don't show a cause, the line says so: "The rounds don’t show why
  yet." It read "Not traced yet: the record does not say why."
- An address helper nothing used any more is gone.

### Verification

- Unit tests beside the files, `tsc` and `clubhouse:check`. No pictures were taken.
