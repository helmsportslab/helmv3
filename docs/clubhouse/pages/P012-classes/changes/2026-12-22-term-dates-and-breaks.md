# 2026-12-22 — classes

## 2026-12-22 — Class times follow the team's own term

```text
Design package: none (fixes from the December audits)
PR/commit:      #3156, claude/project-thread-2mfenh
Contract IDs:   CH-2073 (new)
Actions:        saving the term dates, or adding or removing a break, now rebuilds class meetings
Data impact:    rewrites a team’s class meetings from today on; earlier days are never touched; no migration
Held items:     `scripts/repair/rebuild-class-meetings.ts` has not been run (dry run by default)
```

### Changed

- **A class added or imported** in the last three weeks of a term goes in the
  coming term. The page still shows the term in progress.
- **Class meetings** use the team's saved term dates and breaks, in the
  calendar, the availability check, the class form and the import.
- **Saving the term or a break** brings that team's classes in line from today
  on. If that part fails, a toast says so (CH-2073).

### Why

Meetings were written from fixed term windows, so classes showed in a break and
after the last day, and saving a term or a break changed nothing.

### Verification

- `__tests__/classes.test.tsx`, `__tests__/class-awareness.test.tsx`, and the
  term tests in `src/test/lib`. Each new test failed before its fix.
- **Open:** a class imported with a chosen first day still to come loses that
  day the next time its team's term or break is saved.
