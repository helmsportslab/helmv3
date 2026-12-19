# Changelog

## 2026-12-19 — Stats: the batched pager moves to a shared module; detailed stats pages shots in batches

```text
Design package: none (performance fix, Sentry N+1 17K)
PR/commit:      agent/stats-detail-shot-paging
Contract IDs:   none
Actions:        none
Data impact:    none (the same reads; no migration, no write)
Held items:     none
```

### Changed

- `data/paging.ts` is now a re-export of `src/lib/supabase/fetch-all-rows-together.ts`
  (the batched pager moved there, unchanged) so the server stats read can use
  it without importing Clubhouse code. Clubhouse imports are unaffected.
- The detailed stats read pages `golf_shots` and `golf_holes` in batches of 1, 2,
  4, then 8 pages together instead of one request at a time. Same rows, shorter
  waiting chain; no visible change.
