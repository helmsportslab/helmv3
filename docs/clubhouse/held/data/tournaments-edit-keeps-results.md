# HELD DATA PLAN: Editing a tournament keeps its results (P016)

```text
Plan ID: HD-tournaments-edit-keeps-results
Status: HELD
Pages: Tournaments (P016)
Feature: calendar_events
Migration: supabase/migrations/20261223090000_golf_tournament_edit_keeps_results.sql
Date: 2026-12-22
```

## Requirement

Root cause tournaments-10 (2026-12-22). `golf_tournament_update` paired the rounds sent with the rounds stored by position. Taking out the first of three rounds removed the third and moved the first two, and an official event could be moved to other days.

1. **Rounds pair by id.** A payload that sends any round id pairs by id. One with no ids still pairs by number.
2. **Scores hold their round.** A round with one of our scores, or a score in the field, can't be removed or change its number (`round_has_scores`).
3. **Finished results hold the event.** Once the event is official, a change to its days, course, format, players, counting, holes or rounds is refused (`reopen_first`). With some rounds final, the same holds for the first day, the format and those rounds; a round still to play can move.
4. **The rest still saves.** Name, host, results link, ties, field size and lock time save at any time.

## Tables / columns

- **Changed constraint:** `golf_tournament_rounds_tournament_id_round_number_key` becomes DEFERRABLE INITIALLY IMMEDIATE, so rounds can trade places inside one edit. No code uses it as an ON CONFLICT target.
- No new table, column or row change.

## RLS / permissions

None change. The function stays SECURITY INVOKER with the same signature and grants.

## SQL preparation status

WRITTEN — HOLD — NOT APPLIED. Run on 2026-12-22 on a scratch PostgreSQL 16 holding the real tournament migrations and stand-ins for the base tables: all 17 checks passed with pgTAP's functions stubbed, and three of the first four failed without the file. It has not run on staging or on a full local stack.

Read only count on production, 2026-12-22: 9 tournaments, 3 official, 3 with a final round. The live function body is byte for byte the one this file replaces.

## Rollback

`supabase/rollbacks/20261223090000_golf_tournament_edit_keeps_results.rollback.sql` puts back the function and the plain constraint. Run once on the same scratch database, after the file.

## Tests

`supabase/tests/rls/golf_tournament_edit_keeps_results.sql` (17 checks) and `src/app/golf/actions/__tests__/tournaments.test.ts` (the refusal's words, and that ids are sent).
