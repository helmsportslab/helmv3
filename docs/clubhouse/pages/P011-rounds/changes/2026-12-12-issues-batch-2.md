# P011 — Changelog

## 2026-12-12 — Rounds: the setup read fallback says what didn't load

```text
Design package: none (GitHub issues, batch 2)
PR/commit: agent/clubhouse-issues-2
Contract IDs: none
Actions: none
Data impact: none
Held items: none
```

### Changed

- `setup-reads.ts`: an error with no message reads "This didn’t load." (#2878).

### Why

- "Something went wrong." names nothing.

### Verification

- The `error-copy` guard.
