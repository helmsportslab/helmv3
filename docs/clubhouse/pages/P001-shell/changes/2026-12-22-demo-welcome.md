# P001 — Changelog

## 2026-12-22 — The demo says where you are

```text
Design package: none (one sheet, from the shell's own parts)
PR/commit:      agent/crm-demo-templates
Contract IDs:   CH-1915
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- A visitor landed on a coach's home with nothing to say whose team it was or
  what to press. The first page now opens a sheet: whose team this is, that
  nothing they change is kept, and three places to start (CTL-P001-090 to 092).
- The pricing nudge starts counting after that sheet closes.

### Verification

- `src/clubhouse/__tests__/shell.test.tsx` › CH-1915.
- Seen in WebKit at 402 px and 1440 px on staging's demo team.
