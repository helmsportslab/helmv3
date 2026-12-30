# Clubhouse cross-page changes

## 2026-12-23 — Ticks kept on a phone are own work only

```text
Design package: none
PR/commit:      the pull request that joins #3236 and #3265
Contract IDs:   none added
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- `lib/kept-ticks.ts` keeps and sends a player's own work. A make-up tick kept
  from before is ignored, since make-ups are out of the app.

### Verification

- The kept ticks and own work tests. Not checked on an iPhone.
