# P001 — Changelog

## 2026-12-22 — Shell: the offline sender sends when the app is opened again

```text
Design package: none (root causes rounds-05 and rounds-06)
PR/commit:      claude/project-thread-kji3df
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- `shell/OfflineSync.tsx`: opening the app from the background sends what is
  waiting at once. A round with no signal is reported once, not on every try.

### Verification

- `offline-sync.test`, `offline-sync-after-round.test`.
