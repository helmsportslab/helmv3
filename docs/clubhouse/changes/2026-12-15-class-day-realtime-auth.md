# Shared pieces — 2026-12-15 — class awareness joins realtime signed in

- `lib/use-class-day.ts`: the team's `golf_class_exceptions` channel joins only
  after `supabase.realtime.setAuth()`. The table grants SELECT to
  `authenticated` only, so a join that beat the session went in as `anon` and
  Postgres refused it ("invalid column for filter team_id", production
  2026-12-15 00:07 UTC), leaving class changes without live updates. A reader
  that leaves first never joins; a failed `setAuth` is reported and still joins,
  as before.
