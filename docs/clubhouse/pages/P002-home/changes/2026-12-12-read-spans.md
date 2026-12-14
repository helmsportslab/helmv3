# P002 — Changelog

## 2026-12-12 — Home: each read is named in the request's trace

```text
Design package: none (GitHub issue #2965)
PR/commit: agent/home-read-spans
Contract IDs: none
Actions: none
Data impact: none
Held items: none
```

### Changed

- `data/read-span.ts` (new): `readSpan(page, name, read)` wraps a read in a
  Sentry span named `home.coach.<read>` or `home.player.<read>`.
- `home.ts`, `player-home.ts`: the eleven reads each loader awaits together are
  wrapped. Nothing else changes; the reads start when they did.

### Why

- A 4.6 s iPhone open showed 25 database spans all named "postgresql", so
  nobody could say which read held the page.

### Verification

- Home vitest suites. The spans show in the next production trace after a
  deploy.
