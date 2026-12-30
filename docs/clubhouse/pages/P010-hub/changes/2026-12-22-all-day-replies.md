# P010 — Changelog

## 2026-12-22 — An all-day event takes replies until its day ends

```text
Design package: none (root cause HUB-C18)
PR/commit:      agent/people-batch
Contract IDs:   none
Actions:        none
Data impact:    none until the held database change runs; no stored row changes
Held items:     supabase/migrations/20261223150000 runs before this is released
```

### Changed

- Replies to an all-day event close at midnight in the team's time zone after
  its last day. They closed at 7 PM Eastern, 4 PM Pacific, on the day itself.
- Calendar, Home and the reply action follow the same rule.
- The coach's RSVPs section and Home's replies count keep the event until then.

### The database half

The database refuses a late reply too, by the old rule, so the screens alone would
offer a reply that fails to save. `20261223150000_golf_all_day_replies_until_day_ends`
gives it the same rule. It is written and has not been run anywhere.

### Verification

- `src/lib/calendar/__tests__/reply-lock.test.ts`, `hub.test.tsx`,
  `player-asks.test.ts`, `calendar-parity.test.tsx`, `src/test/lib/calendar/rsvp.test.ts`.
- `supabase/tests/rls/golf_all_day_replies_until_day_ends.sql` is written, not run.
