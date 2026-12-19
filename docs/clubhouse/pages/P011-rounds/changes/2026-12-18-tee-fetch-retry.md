# P011 — Changelog

## 2026-12-18 — Rounds: the tee list is read again once after a dropped connection

```text
Design package: none (reliability fix from the 2026-12-18 error watch)
PR/commit:      agent/round-tee-fetch-retry
Contract IDs:   none new; CH-11208 (the tee list's retry notice) unchanged
Actions:        none
Data impact:    none (no migration, no write; the same read, tried twice)
Held items:     none
```

### Changed

- `screens/rounds/entry/setup-reads.ts`: the tee list read (`rounds.tees`)
  retries once, after a short pause, when the network drops mid-request
  ("Load failed", "Failed to fetch", "network connection was lost"). Any other
  error is not retried. A second drop is reported as before and the tee list
  shows the existing CH-11208 retry notice; a failed read is never cached.
