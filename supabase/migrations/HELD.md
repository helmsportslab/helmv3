# Deliberately unapplied migrations

<!-- markdownlint-disable MD013 MD060 -->

A migration file that exists here but has no row in the ledger looks identical
whether it was **held on purpose** or **forgotten**. This file is the
difference.

## Why this exists

The 2026-08-19 reconciliation resolved 32 unaccounted migration files. Two of
them are unapplied *by decision* — and that was knowable only because two people
said so in conversation. Nothing in the repository or the database recorded it.
Had those conversations not happened, both would have looked exactly like the
other thirty.

**A missing record of a deliberate non-application is indistinguishable from an
oversight.** Every future audit re-opens the same question and reaches the same
dead end, because there is nowhere the answer could have been written down.

There is now. If you decide not to apply a migration, add a row. One line.

`npm run db:apply` (`scripts/db/apply.mjs`) is the usual path from a merged
migration file to production (`docs/operations/APPLY_PATH.md`). This file is
the register for anything that does not take it cleanly: a migration held back
on purpose, one applied by another route (and later reconciled here), or one
whose status needs a recorded reason. `db:apply` refuses to proceed past a file
marked **HOLD**/**OBSOLETE** here unless `--held-override <row anchor> --reason
"..."` is passed.

A HOLD row says why a migration was not applied. It stays held until
that reason (and any ordering or app-side prerequisite) is settled; AGENTS.md "Invariants" says which
changes also need Nick's yes. Then update the row when you apply or retire it.

This is not a substitute for `public.audit_log` (which exists, has the right
schema, and has never been written to) — that covers privileged *runtime*
actions. This covers a decision that leaves no runtime trace at all.

## Where production stands (2026-12-21)

`npm run db:status` answers this live: what is applied, what waits, what must never be applied, whether a row here is
wrong, and whether staging has kept up. Trust it over any count below.

- **Nothing is forgotten.** 588 migration files are on `main`; 545 have a production ledger row. The other 43 are
  the 11 below, 8 marked OBSOLETE, `20260730030000` (live, see its row) and 23 older files classified under
  "Local files with no ledger row".
- **Never apply:** `20260607170000`. Its file stays because `20261023170000` refuses to run on a fresh database
  without the function it creates. The other nine files marked never apply were deleted on 2026-12-23 (owner go); a
  replay without them builds, and leaves the functions they touched as production has them. The counts above are from
  before that. Their rows stay below so that `db:apply` still refuses them.

| waiting | files | app needs it? | state |
| --- | --- | --- | --- |
| Countable-round rule in the stats cache (OD-01, Step 7 below) | `20260924120000`, `20260924140000`, `20260925120000`, `20260928120000`, `20260928150000`, in that order, one session | **Yes, for correct numbers:** the TypeScript loaders use the rule and the cache does not | Owner's yes. 5 test rounds and 14 total-only rounds are still in the cache, across 7 players. Rehearsed on staging 2026-12-21, rolled back: 7 of 100 players change, 3 averages move (at most 1.12), one best round goes from 37 to 68. The live bodies still match the recorded fingerprints |
| Remove signed-out (`anon`) table access (Step 9 below) | `20261007102000` | No, extra safety: RLS is on for all 342 tables | Owner's yes. Reviewed "apply as is". 712 grants on 105 relations live; re-capture the rollback first. Rehearsed on staging 2026-12-21, rolled back: signed out, the three public views read and `golf_players`, `users` and `demo_requests` refuse |
| Only the server makes someone a coach | `20261223050300` | No, but **the app must be live first**: before the app change in #3172, every new coach would stay a player | Owner's yes by name, after #3172 is live and this is reviewed |
| Players read their practice reviews | `20261028120000` | No coach screen shares one yet | Apply with the feature |
| Agent run log | `20260903150000` | No, the writer tolerates its absence | Not reviewed; do not apply |

**Staging has everything production has** (the 19 files it was missing were applied on 2026-12-21). `npm run db:apply`
now brings it up to date after each production apply; `npm run db:staging -- --apply` does it by hand.

## Apply queue (read-only plan, 2026-10-22)

**History.** Every step here is applied except Step 7 and Step 9 (checked against the ledger 2026-12-21).

Built from this register, the production ledger (`list_migrations`, read-only,
2026-10-22: 439 files on main, 45 with no ledger row) and `git merge-base`
against the commit production serves (`d0f467a73`, 56 commits behind `main`
`fada94fac`). Nothing here was applied. Owner approves one file at a time; the
rows below stay HOLD until the owner's go.

**Workflow input for every file** (`db-apply`, run from `main`): `migration` =
the file name; `mode` = `dry-run` first, read the printed plan, then `apply`;
`allow_out_of_order` = ticked, because the 45 older unapplied files below keep
the ORDER GUARD pending and each stays unapplied; `held_override` = the file
name (free text, the row anchor) and `reason` = one line quoting the owner's
approval, because the row is still HOLD. The `-- VERIFY:` queries run after the
apply and each must return a row. After an apply, update the row to APPLIED and
run `npm run db:types` only where the file says so.

### Tier 1: no deploy needed, apply one at a time

- **Step 1.** `20261001000000_submit_round_expected_updated_at.sql` (QUEUE doc-31, #2189).
   Adds the stale-device check inside `submit_round_atomic`; a missing
   `expected_updated_at` key skips it. App side is live (#2189 is in the served
   release). Low to medium risk (one function body, anchor found once in the
   live body, md5 `c522e4cd…`). Rollback: `supabase/rollbacks/20261001000000_submit_round_expected_updated_at.rollback.sql`. Needs the
   owner's review before apply.
- **Step 2.** `20261017110000_golf_round_totals_null_putts.sql` (no QUEUE row; Fairway
   rounds audit). `recompute_golf_round_totals` stops treating a missing putt
   count as zero. Production effect: 0 of 757 completed rounds change; 27 of 54
   in-progress rounds go from 0 putts to NULL on their next hole write. Low
   risk. Rollback in the file header (`-- ROLLBACK:`, the live body). Order:
   never apply `20260708141000` after it (that draft reverts this fix);
   it was retired as OBSOLETE on 2026-11-27.
- **Step 3.** `20261017102000_golf_event_attendance_players_own_rows.sql` (QUEUE doc-32 and
   pr-10, #2201). Players read only their own RSVP row; counts come from the new
   `golf_event_attendance_counts`. The readers that call it
   (`attendance-counts.ts`, Fairway `getEventRSVP`) are in the served release,
   so no deploy is needed first. Medium risk. **Visible change on live
   Fairway:** a player no longer sees teammates' names and replies in the event
   drawer; the owner decides that with the apply. Rollback in the file header.
- **Step 4.** `20261005120000_golf_shot_tables_hardening.sql` (no QUEUE row). **Applied 2026-11-27 (db-apply run 81, VERIFY 4/4).** Revokes
   `anon` on six golf tables, revokes EXECUTE on two functions, drops two
   redundant `golf_shots` indexes (3 s lock timeout). Low to medium risk; no
   live code path uses the revoked access; pgTAP 28 of 28 on 2026-10-07.
   Rollback in the file header. Independent of item 5 and of the last item.
- **Step 5. DONE 2026-12-11.** `20261007100000_golf_rls_helpers_sql_language.sql` (no QUEUE row). Rewrites
   the five team-membership RLS helpers as SQL functions and pins
   `search_path`. Medium risk: every RLS policy calls these. Needs `npm run
   test:rls` and a reviewer pass first. Rollback file exists but predates
   `20260929200000` (applied 10-21): re-pin `is_team_coach` / `is_team_player`
   to `public, pg_temp` after a rollback, or re-capture first.

- **Step 5b.** `20261024150000_golf_standing_refresh_queue.sql` (Clubhouse A+ rows 105/121). New queue table and three service_role functions; depends on nothing. Low risk. The round save's mark and the cron's dirty pass are no-ops until it is applied. `lock_timeout` 3s (its foreign key locks `golf_teams` briefly). Rollback in the file header.

### Tier 2: owner sees numbers move first

- **Step 6.** `20260930150000_golf_sg_penalty_charged_to_earning_shot.sql` (QUEUE chs-62 and
   doc-34). Strokes-gained penalty and shot-end rules; `is_test` rounds store
   NULL strokes gained. Owner approved the rule 2026-09-30; applying is a
   separate go after the before/after numbers in
   `docs/operations/2026-09-30-sg-penalty-and-shot-end-before-after.md`. Medium
   risk, data-moving: after apply run the batched recompute block in the file
   header, then refresh player caches and Standing for all teams. The DO guard
   refuses unless the live bodies match md5 `7f8fc142…` and `a51718c1…`.
   Rollback file exists. Independent of the OD-01 chain.
- **Step 7.** The OD-01 chain, one session, in this order: `20260924120000_golf_countable_round_stats_cache.sql`, then `20260924140000_golf_standing_pressure_gap_parity.sql`, then `20260925120000_golf_standing_team_pct_floor_5.sql`, then
   `20260928120000_golf_putt_make_pct_countable_non_test.sql`, then
   `20260928150000_golf_stats_cache_exclude_test_rounds.sql`; then the cache and
   Standing refreshes in the first file's header (QUEUE chs-62 and doc-34).
   Changes every cached golf average, best round, SG and pressure-gap figure
   at once (the 37-stroke round drops out; 10 team percentiles go NULL). Medium
   to high risk for what Nick sees, not for the schema. Each file's DO guard
   refuses to run if the live function bodies differ from the md5s in its row, so
   a mismatch fails closed. No rollback capture files exist: capture the four
   live bodies (md5s are in the first row) before step one. The owner's
   decision, per OD-01 and Q-128, is the gate; do not split the chain.
   Live re-check 2026-12-10 (read-only): `update_player_stats_complete`,
   `update_player_stats_strokes_gained`, `refresh_player_standing_round_metrics`,
   `refresh_player_standing` and `refresh_player_standing_shot_metrics` still
   match. `refresh_player_stats_cache` is now `5bbac2bf…`, not `da0ba538…`:
   `20261116200000` patched its scramble lines in place, and OD-01's own copy
   already carries that rule (`OR h.sand_save = true`), so applying OD-01 does
   not undo it. The two SG functions moved with `20260930150000` (OD-01 does not
   replace them). The two countable-round helpers exist since Step 7b. Why it
   matters now: Standing's baseline, the Deep dive's strokes gained, CoachHelm's
   putt, par-type and course reads and the chat's stat tool all read this
   cache, which still counts test and uncountable rounds.

- **Step 7b. DONE 2026-11-18.** `20261118030000_golf_countable_round_helpers.sql`, then `20261024151000_golf_player_standing_season.sql` (Clubhouse A+ rows 104/105). Independent of the OD-01 chain: the helpers file creates the two countable-round helpers the season file calls (its DO block refuses without them), copied exactly from OD-01, so this step can run before or after Step 7. New table and RPC only; Fairway's Standing is not touched. Then, in the same session, run the season refresh in its header. Rollback in the file header.

### Tier 3: needs a deploy first

- **Step 8. DONE 2026-12-11.** `20261017005000_golf_players_select_drop_teammate_branch.sql` (QUEUE doc-33
   and pr-09, #2269 / #2275 / #2276). A player can read only their own
   `golf_players` row. Prerequisite: a deploy that carries `main`'s reads
   through `golf_player_profiles` (`d86aa917` for #2269 and `45906c55` for
   #2276 are on `main` and not in the served release), then this file. Medium
   to high risk if applied early (teammate reads fail). Rollback SQL in the
   file header. Owner deploys; the apply waits for it.

### Last, highest risk

- **Step 9.** `20261007102000_revoke_anon_public_table_grants.sql` (no QUEUE row). Removes
   every `anon` privilege in `public` except the landing-page demo insert and
   three public views (810 grants live on 2026-10-11). Needs a full anon-path
   audit, `test:rls` and owner sign-off. Re-capture the ACL rollback snapshot
   right before apply (it predates `20260929200000`, `20261005120000` and the
   10-21 applies). Apply after item 4.

### Not applyable as written (retire or rewrite, owner decides)

- `20260903150000_helm_debug_agent_runs.sql`: R3, `db-migration-reviewer` not
  yet run; the writer is fail-open, so nothing waits on it.
- OBSOLETE, never apply or stamp: `20260528011000`, `20260928160000`, and,
  retired 2026-11-27 (owner go): `20260708141000` (would revert item 2),
  `20260715141727` (no eligible team), `20260905091000` (superseded by
  `20260923000000`, applied), `20261025070400` (the Vercel cron is the
  scheduler), `20261025060000` (course history read measured at about 5 ms).
- No ledger row and not "held" but unresolved in the reconciliation tables
  below (read the row, check live state read-only, then close it):
  `20260621170000`, `20260623131038`, `20260625000080`, `20260730020000`,
  `20260730030000`, `20260825222432`. The other older files without a ledger row
  are recorded APPLIED-ELSEWHERE.

## The register

Rows whose migration was applied before 2026-12-21 are in `docs/archive/database/HELD-2026.md`, word for word. A row
stays here while its file waits, must never be applied, or explains an older file that has no ledger row.

| migration | status | why | decided |
|---|---|---|---|
| `20261212150000_golf_bell_card_data_and_keep.sql` | **APPLIED 2026-12-23 to production** (rehearsed on staging in a block that rolled back, every VERIFY query passed; applied in one transaction with its ledger row through the Supabase connector, the same VERIFY queries passed on production; additive only). It was applied under the owner's general go for changes that delete or overwrite nothing, a few minutes before he said that existing holds stay; the hold was not lifted for this file by name. Staging still lacks it until `npm run db:staging -- --apply`. Was: **HOLD — waits on Nick's yes** | The phone bell's one-at-a-time sheet (docs/clubhouse/notifications DATA-CONTRACT.md, PR #2980's hand-off): adds `golf_calendar_notifications.data` (rich card keys for event and message rows) and `snoozed_until` on both notification tables (Keep until tomorrow, per device until then). Three nullable columns, no backfill, no policy change. The hand-off brief says write it and do not apply it without the owner's yes. No code reads the columns yet; the feed selects them only after this is applied. | 2026-12-12 |
| `20260607170000_gender_aware_strokes_gained.sql` | **OBSOLETE** | Never apply. It ran on production on 2026-06-07 without a ledger row, and `20260607200000` replaced it the same day with a scale per team (`sg_scale_for_player`, live). Running it now would put back June's `recalculate_round_strokes_gained` and `calculate_round_strokes_gained` over `20260930150000`, `20261023170000` and `20261202120000`. | 2026-12-21 |
| `20260708141000_gate_secdef_ownership_and_redemption.sql` | **OBSOLETE** | **Retired 2026-11-27 (owner go: "Apply what needs to be applied and retire what needs to be retired", chat 2026-11-27).** Never apply as written: it re-creates `recompute_golf_round_totals` with the pre-`20261017110000` body (applied 2026-10-31), so it would revert the null-putts fix and drop the `20261114090100` total-score patch, and its ownership guard RAISEs for service_role writes. Any SECURITY DEFINER guard it meant to add goes in a new migration built on the live bodies. Stays in the tree because a fresh replay runs it before `20261017110000`. Was: Draft. Gates SECURITY DEFINER ownership + redemption; not finished and not reviewed. Applying an unfinished privilege change is worse than the drift it addresses. **Order (2026-10-17):** if this is ever applied, apply it BEFORE `20261017110000_golf_round_totals_null_putts.sql`, never after: it re-creates `recompute_golf_round_totals` with the old body that counts a missing putt count as zero putts, so applied after `20261017110000` it reverts that fix. `20261017110000` then replaces this file's recompute body without the guard (the guard breaks service_role writes; see that row), so the guard's fixed version goes in a new migration built on `20261017110000`'s body. **File deleted 2026-12-23 (owner go: "delete the never apply files"); it is in git history.** | pre-2026-08-19, recorded 2026-08-19 |
| `20260715141727_baseball_legacy_stats_backfill.sql` | **OBSOLETE** | **Retired 2026-11-27 (owner go: "Apply what needs to be applied and retire what needs to be retired", chat 2026-11-27).** Read live 2026-11-27 (read-only): no team is eligible (both teams with legacy stats already have box-score rows), so applying it would change nothing. Stays in the tree for fresh replays. Was: Legacy stats backfill. Data migration over baseball history, explicitly held across multiple sessions. Baseball is seed data nobody uses, so there is no cost to leaving it and a real cost to a bad backfill. **File deleted 2026-12-23 (owner go: "delete the never apply files"); it is in git history.** | pre-2026-08-19, recorded 2026-08-19 |
| `20260528011000_harden_coach_insights_update_grants.sql` | **OBSOLETE** | Do **not** apply, and do **not** stamp. See below. **File deleted 2026-12-23 (owner go: "delete the never apply files"); it is in git history.** | 2026-08-19 |
| 13 production-only `schema_migrations` versions with no repo file (`20260825233238`, `20260825125512`, `20260825124728`, `20260825121433`, `20260825121310`, `20260825121238`, `20260824023141`, `20260823235118`, `20260823233509`, `20260823233504`, `20260821165627`, `20260821114110`, `20260820172125`) | **VERIFIED APPLIED — RECORDED UNDER DIFFERENT VERSIONS/NAMES** | Read-only ledger + catalog investigation 2026-08-26: every one of the 13 traces to a repo migration file producing the same catalog effect — 12 under the same `name` but a different version-number stamp, one (`restore_atomic_lifecycle_capability_v2`) under a different name with byte-identical logic to `20260825093000_restore_atomic_lifecycle_capability.sql`. None of these 13 is itself a reason a rebuild would diverge from production — the DDL for each is already in the tree (verified by byte-diff or live catalog check per version, see the doc). That is narrower than "a `db reset` reproduces production": it does not, for reasons already recorded three rows above (`HOLD`/`OBSOLETE`/not-yet-applied entries unrelated to these 13). One real discrepancy found along the way: `20260824030000_allow_completed_round_reclassify.sql`'s own header says `STATUS: PREPARED, NOT APPLIED`, but its effect (the `'reclassify'` branch on `guard_golf_round_lifecycle`, plus `public.reclassify_golf_round`) is live in production and has been since 2026-08-24 — the comment is stale, not the schema. Full per-version evidence and owner options (repair-only files vs. `supabase migration repair` vs. accepting the drift) in `docs/operations/2026-08-26-migration-history-drift.md`. | 2026-08-26 |
| `20260903150000_helm_debug_agent_runs.sql` | **HOLD — R3, not yet reviewed** | Prepared for the Bridge Premium Observability Phase 5 (Engineering OS) build, per `docs/ai-system/briefs/BRIDGE_PREMIUM_OBSERVABILITY_BRIEF_2026-09-03.md` and `memory/decisions/ADR-2026-09-03-control-plane-owner-decisions.md`'s `AGENT_FLIGHT_RECORDER_STORAGE` row (`helm_debug.agent_runs` table, RPC-gated, service-role only, on the golf Flight Recorder pattern). Adds one table (`helm_debug.agent_runs`) inside the already-applied `helm_debug` schema, one private sanitizer (`helm_private.agent_run_safe_payload`), and three public service-role-only facades (`helm_debug_record_agent_run`/`helm_debug_list_agent_runs`/`helm_debug_get_agent_run`). R3 per `memory/system/golfhelm-engineering-os.md`: SECURITY DEFINER facades plus grant changes on a schema already carrying live production data (`trace_runs`/`trace_steps`). Confined entirely to `helm_debug`/`helm_private`; touches no `golf_*` or `baseball_*` object and does not modify any existing function, unlike `20260825200811`. Daily reliability may investigate and prepare this file but must never apply it; only the owner executes the production apply, and `db-migration-reviewer` review is mandatory first — **not yet performed**. Cannot verify prod state for a table this migration itself creates (see the file's own `VERIFIED:` note). Before applying, confirm `helm_debug.trace_runs`/`trace_steps` still exist as expected (this file assumes but does not recreate the schema) and re-read the file's ACL tripwire output. While unapplied, the application-layer writer (`src/lib/admin/agent-runs/record.ts`) is fail-open by design: every call is expected to no-op or swallow a "function does not exist" failure rather than block the self-heal loop it instruments. | 2026-09-03 |
| `20260924120000_golf_countable_round_stats_cache.sql` | **HOLD** | Owner decision OD-01 (2026-09-24): write and review the countable-round rule for the player stats cache and standings, but do not apply until the owner approves. Applying changes every cached golf average, best round, SG and pressure-gap figure at once (the Sep 17 37-stroke round drops out), and it must be followed by the cache refresh in its header. **Amended 2026-10-01 (Q-128, owner: fix the files, owner applies; still HOLD):** as first written it also dropped every round posted as an 18-hole total only (no nines, no holes), which Stats counts in scores since Q-123. It now follows that split: a new `golf_round_is_score_countable` (the hole rule or a completed, plausible 18-hole total-only round) feeds the SCORE figures (18-hole scoring average and to par, best and worst round, last 5/10 and trend, the Standing pressure gap) and `golf_round_is_countable` is unchanged for every hole figure (hole sums, putts and penalty denominators, par averages, SG, opening-hole gap). `rounds_played`, the season count and the first/last dates stay on the hole rule on purpose (the Standing gate `rounds_played >= 5`); a player whose only rounds are totals keeps a cache row with `rounds_played` 0. Read-only production sizing 2026-10-01: 14 such rounds (qualifiers of 25-26 Sep, 7 players on one team), so those players' 18-hole scoring average moves by -0.63 to +0.41 against the hole rule alone. The four hole-less fixture rounds are test rounds but total-only shaped, so they count in score figures until `20260928150000` runs: apply it in the same session. New md5 of OD-01's `refresh_player_standing_round_metrics` body: `a82c0849e1ba71b6001054c680828343`, length 10288 (was `d343740516f570d7a6a250273ce9bf11`, 9984). Replayed in order on a scratch Postgres 16; not applied to any shared database. Live production bodies of the four replaced functions, read-only 2026-10-01, still equal the bodies this file was built from (md5 of prosrc: `update_player_stats_complete` `3d0421e352bcd76a371e83f8682c4399`, `update_player_stats_strokes_gained` `b37be3880be143c6626c7f2df4d27dac`, `refresh_player_stats_cache` `da0ba53873b7c8ac519b9541f0b5f2eb`, `refresh_player_standing_round_metrics` `547970cd6df11be75d529b8b449fe894`); re-run before applying. NUM-24 (`20260924140000_golf_standing_pressure_gap_parity.sql`) builds on this file's Standing function body; apply it right after. **Live re-check 2026-10-12 (read-only, still HOLD):** every md5 the chain's guards and fingerprints expect of a live body still matches (`update_player_stats_complete` `3d0421e3…`, `update_player_stats_strokes_gained` `b37be388…`, `refresh_player_stats_cache` `da0ba538…`, `refresh_player_standing_round_metrics` `547970cd…`, `refresh_player_standing` `69ee2ec4…`, `refresh_player_standing_shot_metrics` `549c4630…`, `recalculate_round_strokes_gained` `7f8fc142…`, `calculate_round_strokes_gained` `a51718c1…`); the OD-01 helpers do not exist in production. Apply order: `20260924120000` → `20260924140000` → `20260925120000` → `20260928120000` → `20260928150000`, then the cache and Standing refreshes. No md5 DO guard was added to this file for the four fingerprints: a database built from the migration history need not carry production's exact prosrc (see `20260925120000`'s two accepted `refresh_player_standing` bodies), and that could not be proven without a full local reset; re-run the fingerprint SELECT by hand before applying. | 2026-09-24, amended 2026-10-01, re-checked 2026-10-12 |
| `20260924140000_golf_standing_pressure_gap_parity.sql` | **HOLD** | NUM-24 (2026-09-24). Apply only AFTER `20260924120000_golf_countable_round_stats_cache.sql` (OD-01), in the same session; the file's DO block refuses to run unless the live `refresh_player_standing_round_metrics` body is OD-01's as amended for Q-128 (md5 `a82c0849e1ba71b6001054c680828343`, length 10288; it was `d343740516f570d7a6a250273ce9bf11` before the amendment). Makes Standing's pressure gap use the shared rule in `src/lib/golf/metrics/pressure-gap.ts`: 18-hole to-par basis and the legacy `'qualifying'` spelling. Read-only sizing: 0 `'qualifying'` rounds; 2 of 10 players move, by at most 0.33 strokes. One standing refresh after both files covers both. **Q-128 amendment 2026-10-01 (still HOLD):** the countable call in both pressure-gap CTEs is now OD-01's `golf_round_is_score_countable`, so a round posted as a total only counts in the gap, as in Stats; this file's body and guard are regenerated (resulting body md5 `e4472b58a075b5e4c04345257ab54f10`, length 10839). Of the 7 players with total-only rounds, 1 has enough rounds for the gap before and after (it moves 4.87 strokes). Replayed after amended OD-01 on a scratch Postgres 16; not applied to any shared database. **Live re-check 2026-10-12 (read-only, still HOLD):** every md5 the chain's guards and fingerprints expect of a live body still matches (`update_player_stats_complete` `3d0421e3…`, `update_player_stats_strokes_gained` `b37be388…`, `refresh_player_stats_cache` `da0ba538…`, `refresh_player_standing_round_metrics` `547970cd…`, `refresh_player_standing` `69ee2ec4…`, `refresh_player_standing_shot_metrics` `549c4630…`, `recalculate_round_strokes_gained` `7f8fc142…`, `calculate_round_strokes_gained` `a51718c1…`); the OD-01 helpers do not exist in production. Apply order: `20260924120000` → `20260924140000` → `20260925120000` → `20260928120000` → `20260928150000`, then the cache and Standing refreshes. | 2026-09-24, amended 2026-10-01, re-checked 2026-10-12 |
| `20260925120000_golf_standing_team_pct_floor_5.sql` | **HOLD** | NUM-35 follow-up (2026-09-25): raises the team percentile floor (`v_min_team_n`) from 3 to 5 in `refresh_player_standing`, `refresh_player_standing_round_metrics` and `refresh_player_standing_shot_metrics`, matching `PERCENTILE_MIN_TEAM_N = 5` in `src/lib/coachhelm/v2/stats/percentiles.ts`. One constant and its COMMENT per function; nothing else changes. Apply only AFTER `20260924120000` (OD-01) and `20260924140000` (NUM-24), in the same session; the file's DO block refuses to run unless all three live bodies match the md5s in its header (round-metrics must be NUM-24's). Read-only sizing: 10 of 956 team percentiles (7 players, teams of 3-4) go NULL on the next refresh; percentiles.ts and StandingBar already gate at 5, other `team_pct` readers were not audited. Run the three refreshes in the file header after apply. **Q-128 amendment 2026-10-01 (still HOLD):** OD-01 and NUM-24 now count a total-only round in the pressure gap, so their round-metrics bodies changed; this file's guard expects NUM-24's regenerated body (md5 `e4472b58a075b5e4c04345257ab54f10`, was `e014336d66939113f5dfcb07954bca28`) and its own round-metrics body is regenerated to match (resulting md5 `a08c5d7952f026138c51cbaf7b8b2a25`, was `fa4f30acb694a44697f830ac44c2ddb3`; the other two resulting md5s are unchanged). Replayed in order on a scratch Postgres 16 with the guard passing; not applied to any shared database. Owner applies. **Live re-check 2026-10-12 (read-only, still HOLD):** every md5 the chain's guards and fingerprints expect of a live body still matches (`update_player_stats_complete` `3d0421e3…`, `update_player_stats_strokes_gained` `b37be388…`, `refresh_player_stats_cache` `da0ba538…`, `refresh_player_standing_round_metrics` `547970cd…`, `refresh_player_standing` `69ee2ec4…`, `refresh_player_standing_shot_metrics` `549c4630…`, `recalculate_round_strokes_gained` `7f8fc142…`, `calculate_round_strokes_gained` `a51718c1…`); the OD-01 helpers do not exist in production. Apply order: `20260924120000` → `20260924140000` → `20260925120000` → `20260928120000` → `20260928150000`, then the cache and Standing refreshes. | 2026-09-25, amended 2026-10-01, re-checked 2026-10-12 |
| `20260928120000_golf_putt_make_pct_countable_non_test.sql` | **HOLD** | CoachHelm deep audit row 24 (2026-09-28): `update_player_putt_make_pct` adds `is_test = false` and the OD-01 countable-round rule to its putts CTE and its `first_round_date` subquery; nothing else in the body changes. Apply only AFTER `20260924120000` (OD-01), which creates `golf_round_is_countable`; the file's DO block refuses to run without it. Applying it before OD-01 is impossible by construction; applying it at all changes lifetime putt make % for any player with a test or uncountable round (read-only sizing 2026-09-28: 18 test-round putts of 20,848, one player). Run the cache refresh in the file header after apply. Replays on the local stack with the rest of the chain. Owner applies. **Live re-check 2026-10-12 (read-only, still HOLD):** every md5 the chain's guards and fingerprints expect of a live body still matches (`update_player_stats_complete` `3d0421e3…`, `update_player_stats_strokes_gained` `b37be388…`, `refresh_player_stats_cache` `da0ba538…`, `refresh_player_standing_round_metrics` `547970cd…`, `refresh_player_standing` `69ee2ec4…`, `refresh_player_standing_shot_metrics` `549c4630…`, `recalculate_round_strokes_gained` `7f8fc142…`, `calculate_round_strokes_gained` `a51718c1…`); the OD-01 helpers do not exist in production. Apply order: `20260924120000` → `20260924140000` → `20260925120000` → `20260928120000` → `20260928150000`, then the cache and Standing refreshes. | 2026-09-28, re-checked 2026-10-12 |
| `20260928150000_golf_stats_cache_exclude_test_rounds.sql` | **HOLD** | CoachHelm deep audit row 47 (2026-09-28): adds `(NOT <alias>.is_test)` beside every `golf_round_is_countable(<alias>.status, ...)` call, `r2` included (fixed 2026-10-01, swap audit §16: the trend subqueries were missed; the DO block now refuses to run unless every call is guarded) in the four OD-01 functions (player stats cache, SG, cache refresh, standing round metrics) by rewriting their live bodies. Apply LAST: after `20260924120000` (OD-01), `20260924140000` and `20260925120000` (the 140000 DO block checks an md5 of OD-01's body). Then refresh every player's cache (command in the file header). 6 test rounds / 3 players today. **Q-128 amendment 2026-10-01 (still HOLD):** OD-01 now has a second helper, `golf_round_is_score_countable`, and the rewrite as first written matched only `golf_round_is_countable`, so it would have applied cleanly and left all 7 score calls unguarded (test rounds still in scoring average, best round and last 5/10; its own calls = guarded check could not see them). It now guards both helpers, and refuses a body that calls any other `golf_round_is_*` helper. Replayed on a scratch Postgres 16: 17 of 17 calls guarded across the four functions, a second run changes nothing, and a planted unknown helper is refused. The four hole-less fixture rounds (test rounds, total-only shaped) count in score figures until this file runs. Owner applies. Since 2026-10-12 its VERIFY is a machine-run `-- VERIFY:` block (all four functions present, every countable call guarded), which `db:apply` runs; it returns one row on the local stack. **Live re-check 2026-10-12 (read-only, still HOLD):** every md5 the chain's guards and fingerprints expect of a live body still matches (`update_player_stats_complete` `3d0421e3…`, `update_player_stats_strokes_gained` `b37be388…`, `refresh_player_stats_cache` `da0ba538…`, `refresh_player_standing_round_metrics` `547970cd…`, `refresh_player_standing` `69ee2ec4…`, `refresh_player_standing_shot_metrics` `549c4630…`, `recalculate_round_strokes_gained` `7f8fc142…`, `calculate_round_strokes_gained` `a51718c1…`); the OD-01 helpers do not exist in production. Apply order: `20260924120000` → `20260924140000` → `20260925120000` → `20260928120000` → `20260928150000`, then the cache and Standing refreshes. | 2026-09-28, amended 2026-10-01, re-checked 2026-10-12 |
| `20260928160000_golf_sg_shot_end_is_next_shot_start.sql` | **OBSOLETE** | **Superseded by `20260930150000_golf_sg_penalty_charged_to_earning_shot.sql`; must never be applied to production** (marked 2026-10-12). Stays in the tree only because a fresh-database replay passes through it before `20260930150000`, whose guard accepts its body. Original note: CoachHelm deep audit row 1 (2026-09-28): `recalculate_round_strokes_gained` values each shot's end from the NEXT non-penalty shot's start (own recorded end only for a hole's last shot), so hole SG telescopes to expected(first) - strokes. Read-only simulation on 667 rounds: stored-vs-shot MAE 0.46 -> 0.007; applying + recompute moves 66 rounds by more than 1 stroke (category splits shift where a lie break sat). Recompute command in the file header. Changes every stored SG figure. **File deleted 2026-12-23 (owner go: "delete the never apply files"); it is in git history.** | 2026-09-28; superseded by `20260930150000` (Q-129): since 2026-10-01 (97b49e304) a guard refuses to run this file once that one is applied; marked OBSOLETE 2026-10-12. |
| `20261007102000_revoke_anon_public_table_grants.sql` | **HOLD — owner sign-off pending** (2026-12-11: db-migration-reviewer verdict apply as is, anon-path audit done; rollback re-captured from production 2026-12-12 04:50 UTC: 106 relations, 817 grants) | Plan phase 6 item 6.4: removes every `anon` privilege in `public` except the landing-page demo insert and three public views. Highest-risk file of the batch (810 anon table grants live on 2026-10-11); RLS already gives anon zero rows, so this is defense in depth. Not applied (no ledger row). Needs a full anon-path audit, `test:rls` and owner sign-off. The rollback is now an exact ACL snapshot, `supabase/rollbacks/20261007102000_revoke_anon_public_table_grants.rollback.sql` (119 relations re-granted exactly as live, plus the postgres default ACLs; read-only capture 2026-10-12), not `GRANT ALL ON ALL TABLES ... TO anon`. Re-capture it right before applying: the snapshot predates `20260929200000` and `20261005120000`, which revoke anon on nine of those tables, so run as captured it would re-grant them. **Health probe dependency (found 2026-10-23):** `/api/health` read `users` through the cookie client, which is `anon` for monitors and `scripts/warm-edge.ts`, so this revoke would have turned every signed-out probe into a 503 and an admin_events warning a minute. The probe now reads `organizations_public_profile`, which keeps its anon grant here; ship that change before applying this file. | 2026-10-11, re-checked 2026-10-12 |
| `20261025070400_golf_push_holds_pg_cron_variant.sql` | **OBSOLETE** | **Retired 2026-11-27 (owner go: "Apply what needs to be applied and retire what needs to be retired", chat 2026-11-27).** The Vercel cron `/api/cron/class-holds-release` is the scheduler (in `vercel.json` on main, 2026-11-27), so this alternative is not needed and applying it would double the ticks. If the scheduler ever moves to pg_cron, write a new migration. Was: P-10 alternative scheduler (pg_cron + pg_net fires the release route each minute, reading the Vault secret `helm_jobs_cron_secret`). Do not apply while the Vercel cron `/api/cron/class-holds-release` is in `vercel.json`: two schedulers would double the ticks (harmless thanks to SKIP LOCKED, but wasteful and confusing). The file raises a clear error if pg_cron or pg_net is not enabled (pg_cron is not declared in `supabase/schemas/shared/01_extensions.sql`, so it is unverified in production). `cron.schedule` is commented out and owner-run. **File deleted 2026-12-23 (owner go: "delete the never apply files"); it is in git history.** | pending owner |
| `20261025060000_golf_course_history_rounds_idx.sql` | **OBSOLETE** | **Retired 2026-11-27 (owner go: "Apply what needs to be applied and retire what needs to be retired", chat 2026-11-27).** Measured 2026-11-27 (read-only EXPLAIN on production): the course history read takes about 5 ms on existing indexes with no Seq Scan, under this row's 20 ms bar. If it slows, re-add the index in a new migration. Was: Written 2026-10-25 (Clubhouse P-7 course page, plan 8.7). One additive partial index on `golf_rounds (player_id, course_id, round_date DESC)` for completed, non-test rounds with a course; it also serves CT-7's "Your last 5 here". No index is expected to be needed: apply only if `EXPLAIN (ANALYZE, BUFFERS)` on the course history read shows a Seq Scan or p95 over 20 ms. Risk low: brief SHARE lock on `golf_rounds`. Order: any time after `20260924130000` (is_test). Rollback: `DROP INDEX IF EXISTS public.idx_golf_rounds_player_course_completed;`. pgTAP: `supabase/tests/rls/golf_rounds_player_course_idx.sql`. **File deleted 2026-12-23 (owner go: "delete the never apply files"); it is in git history.** | 2026-10-25 |


**Tournaments migrations not yet written (2026-10-24; 100200 written 2026-10-25).** Three more P016 files follow `20261024100200`. Each gets its own HOLD row when it is written, not before (same reason: owner applies; product approved by D-80 to D-101, apply not approved, OQ-65): `20261024100300` (player moments, 11-A.2; alters live `golf_player_focus_areas` and adds the published-only reveal: a definer function and an own-row policy; replaces none of 100100's read rules); `20261024100400` (keeps `push_tournaments` in the live `validate_notification_preferences` trigger, 11-B; re-capture the live body first); `20261024100500` (live round, 5L.9; an AFTER trigger on `golf_holes` and the first policies on `realtime.messages`; `db-migration-reviewer` first). Apply order is 100000 to 100500, in one session. Plan: `docs/clubhouse/held/data/tournaments.md`.
| `20261028120000_baseball_practice_reviews_player_read.sql` | **HOLD** | Written 2026-10-28 (BaseballHelm, owner call from the PR 2351 follow-up: players see the practice reviews a coach marks visible, only their own). Adds `baseball_practice_effectiveness_reviews_select_player` (SELECT, authenticated): `visibility = 'player_visible'` AND the reader's `get_my_baseball_player_id()` is in `player_ids` AND `is_baseball_team_member(team_id)`. Drops `bpe_player_read_visible` if present (file-only from `20260624000094`, never live; it let any team member read every visible review of the team). Production read-only 2026-10-28: the only SELECT policy is the staff one and the table has 0 rows, so applying changes nothing anyone sees until a coach marks a review visible. If applied wrongly widened, a player would read teammates' reviews, which carry staff conclusions; the pgTAP suite `baseball_practice_reviews_player_read.sql` checks that it does not. No prerequisite: the player page reads through the player's session and shows no review section until this is applied. Gap: no coach screen calls `setReviewVisibility` yet. On apply, reclassify `bpe_player_read_visible` in `scripts/db/ledger-vs-catalog-accepted.json` to superseded. Held note: `docs/clubhouse/held/data/baseball-practice-reviews-player-read.md`. | 2026-10-28 |
| `20261221230000_crm_contact_log_touches_coach.sql` | **APPLIED to production 2026-12-22 (UTC): hold discharged (merged in #3121; staging rehearsal 25 ok, rolled back; `scripts/db/apply.mjs` from clean main; ledger row recorded, both VERIFY queries passed; PITR marker `2026-12-22T00:29:49Z`)** Was: HOLD | Adds an AFTER INSERT trigger on `crm_contact_log` that moves `crm_coaches.last_contacted_at` forward and takes an unarchived `new_lead` to `contacted`; `get_crm_weekly_kpis` opens and clicks count rows with a `contact_log_id` only. No table, policy or column change. Until applied, a coach row does not follow mail sent from Gmail. | Rehearse on staging with `supabase/tests/rls/crm_contact_log_touch_coach.sql`, then `db:apply` |
| `20261221230100_crm_contact_log_touch_backfill.sql` | **APPLIED to production 2026-12-22 (UTC): hold discharged (merged in #3121; staging rehearsal 25 ok, rolled back; `scripts/db/apply.mjs` from clean main; ledger row recorded, VERIFY passed; afterwards 467 coaches carry a contact date and none is behind the log)** Was: HOLD | Data backfill of the same rule for contacts already logged: 88 dates (25 by a day or more) and 12 stages, with stage history marked `backfill`. Idempotent. | Rehearse on staging, then `db:apply`; record the row counts here |
| `20261221230200_crm_activity_skips_automated_visits.sql` | **APPLIED to production 2026-12-22 (UTC): hold discharged (merged in #3121; staging rehearsal 25 ok, rolled back; `scripts/db/apply.mjs` from clean main; ledger row recorded, VERIFY passed)** Was: HOLD | `v_crm_coach_activity` leaves out demo visits marked `automated`, so the intent ranking stops counting mail filters. Same columns and `security_invoker`. | Rehearse on staging with `supabase/tests/rls/crm_contact_log_touch_coach.sql`, then `db:apply` |
| `20261221230300_golf_demo_sessions_rescan.sql` | **APPLIED to production 2026-12-22 (UTC): hold discharged (merged in #3121; staging rehearsal 25 ok, rolled back; `scripts/db/apply.mjs` from clean main; ledger row recorded, both VERIFY queries passed; 208 of 213 imported visits are marked `automated`)** Was: HOLD | Data backfill: imported demo visits that match a mail-filter pattern become `automated` (208 of 213 on 2026-12-21). The old verdict stays in `quality_reason`. Idempotent. | Rehearse on staging, then `db:apply`; record the row counts here |
| `20261222010000_crm_time_to_open_after_a_day.sql` | **APPLIED to production 2026-12-22 (UTC): hold discharged (merged in #3123; staging rehearsal 6 ok, rolled back; `scripts/db/apply.mjs` from clean main; ledger row recorded, VERIFY passed; staging brought along)** Was: HOLD | `get_crm_time_to_open` counts first opens a day or more after sending; until then one such open fails the call and Results shows no times. Same signature, admin check and grants. | Rehearse on staging with `supabase/tests/rls/crm_time_to_open.sql`, then `db:apply` |
| `20261222230000_crm_people_not_scanners.sql` | **APPLIED to production 2026-12-22 (UTC): hold discharged (merged in #3125; staging rehearsal 39 of 39 pgTAP checks and VERIFY, rolled back; `scripts/db/apply.mjs` from clean main, PITR marker `2026-12-22T16:29:59.329Z`; ledger row recorded, VERIFY passed; staging brought along)** Was: HOLD | CRM numbers count what people did. Adds the views `v_crm_people_events` (opens and clicks from two minutes after delivery; earlier ones are mail scanners) and `v_crm_answers`, the admin-only functions `get_crm_email_results(p_since)` and `get_crm_coach_signs()`, and the one-row table `crm_settings` (sender name, booking link, postal address; admin RLS). `v_crm_coach_activity` and `get_crm_weekly_kpis` read the new views, same columns. No data is changed. **Order: apply before the app that ships with it is deployed**; that app and `scripts/crm/process-sequence-batch.mjs` read the new functions and table and fail without them. The app live today works with it applied. | Rehearse on staging with `supabase/tests/rls/crm_people_not_scanners.sql`, then `db:apply`, then `npm run db:types` from production |
| `20261223010000_crm_templates_shelf_and_mail_history.sql` | **APPLIED to production 2026-12-22 (UTC): hold discharged (merged in #3127; staging rehearsal of VERIFY and all 10 pgTAP checks, rolled back; `scripts/db/apply.mjs` from clean main; ledger row recorded, VERIFY passed)** Was: HOLD | Adds `crm_email_templates.archived_at` and puts away the 21 templates sent once or never (reversible in the CRM; the three in use and the one in a sequence stay). Adds `crm_settings.older_mail_read_to` and `older_mail_tries` (the hourly Gmail job keeps its place in the old mail there) and `crm_settings.daily_goal`. Copies the subject of 446 emails sent in BCC in March and April out of their notes. **Order: after `20261222230000`, before the app that ships with it.** The app from before it works with it applied | Rehearse on staging with `supabase/tests/rls/crm_templates_shelf.sql`, then `db:apply`, then `npm run db:types` from production |
| `20261223035000_golf_messages_hidden_from_me.sql` | **HOLD** (written 2026-12-22, run on a local scratch copy of the schema only) | One rule for messages a person hid by blocking the sender or reporting the message: adds `hidden_from_me(golf_messages)` and `get_golf_conversations_with_details` uses it for the last line, the unread count and "back after a delete". No table, policy or row changes. **Order: after `20261216120000`; before or after the app that uses it.** Until it is applied, the badge and the inbox count and quote hidden messages as they do today | Rehearse on staging with `supabase/tests/rls/golf_messages_hidden_from_me.sql` and `golf_ugc_reports_blocks.sql`, then `db:apply` |
| `20261223036000_golf_message_bell_rows.sql` | **HOLD** (written 2026-12-22, run on a local scratch copy of the schema only) | Ties a bell row to its message: adds `golf_calendar_notifications.message_id` with one row per person per message, and a trigger that removes a deleted message's bell rows and rewrites them when a text is edited. Rows written before it carry no message id and are left alone. **Order: before or after the app that uses it.** Until it is applied, a send writes its bell rows as it does today, a resend of a message that had landed alerts nobody, and a deleted message's words stay in the bell | Rehearse on staging with `supabase/tests/rls/golf_message_bell_rows.sql`, then `db:apply` |
| `20261223050000_golf_message_seats.sql` | **HOLD** (written 2026-12-22, run on a local scratch copy of the schema only) | A person added to a conversation reads it from then on, or from an earlier point the person adding them chose, never earlier than that person can read (`golf_conversation_participants.sees_from`, set by a trigger, never by a member). Files of a deleted message open only for the person who uploaded them. The creator can no longer take somebody out of the Team Channel. Seats that exist today stay as they are, and no row changes. **Order: after `20261223035000`; before or after the app that uses it.** Undoing it lets people added since read everything again | Rehearse on staging with `supabase/tests/rls/golf_message_seats.sql` and `golf_messages_hidden_from_me.sql`, then `db:apply` |
| `20261223220000_golf_message_report_start.sql` | **HOLD** (written 2026-12-23, run on a local scratch copy of the schema only) | A report follows where the reporter's reading starts: a message from before their start (`sees_from`) cannot be reported, so its text is never copied into a report they can read. Adds one function and one trigger under new names; deletes, drops and overwrites nothing. **Order: after `20261223050000`, in the same sitting: until this runs, that file's start does not hold for reports.** | Rehearse on staging with `supabase/tests/rls/golf_message_report_start.sql`, `golf_ugc_reports_blocks.sql` and `golf_message_seats.sql`, then `db:apply` |
| `20261223050300_users_role_server_only.sql` | **HOLD** (written 2026-12-23) | Only the server makes someone a coach: drops two insert access rules (the rollback restores them) and removes no data. **Order: after the app change in #3172 is live; before that, every new coach would stay a player.** | Owner's yes by name, after #3172 is live and the second review passes. |
| `20261223221000_golf_message_bell_start.sql` | **HOLD** (written 2026-12-23, run on a local scratch copy of the schema only) | An edited message's alert follows where its owner's reading starts: when the message is from before their start (`sees_from`), the alert keeps the words it already had, so an edit they cannot read never reaches them. Adds one function and one trigger under new names; deletes, drops and overwrites nothing. **Order: after `20261223036000` and `20261223050000`, in the same sitting as the later one: until this runs, that start does not hold for edited alerts.** | Rehearse on staging with `supabase/tests/rls/golf_message_bell_start.sql`, `golf_message_bell_rows.sql` and `golf_message_seats.sql`, then `db:apply` |
| `20261223223000_golf_deleted_message_files.sql` | **HOLD** (written 2026-12-23) | **Switches on the removal of a deleted message's files, which can't be undone, so it waits for Nick's yes.** One read-only function, for the server only, that says which files of a deleted message may leave storage: only the sender's own upload, in that message's own folder, that no other message names and nobody reported. Deletes, drops and overwrites nothing. Until it runs, the app removes no files when a message is deleted. No order. | After Nick's yes, and once the PR is merged and reviewed: rehearse on staging with `supabase/tests/rls/golf_deleted_message_files.sql`, then `db:apply` |
| `20261223020000_crm_meetings.sql` | **APPLIED to production 2026-12-22 (UTC): hold discharged (merged in #3128; staging rehearsal 65 ok, rolled back; `scripts/db/apply.mjs` from clean main; ledger row recorded, VERIFY passed)** Was: HOLD | Lets the CRM see who opens the booking page and who books. New table `crm_booking_opens`; `crm_events.source` and `booked_at`, and one row per Google event (a UNIQUE constraint in place of the plain index; the table is empty in production); `crm_google_calendar_tokens.bookings_read_at`. `v_crm_answers`, `get_crm_coach_signs` and `get_crm_email_results` gain looks at the booking page and bookings, `get_crm_coach_signs` also has the start of an unfinished meeting or call, `get_crm_events_in_range` gains `source`, and `get_crm_meeting_path` is new. **Order: after `20261223010000`, before the app that ships with it.** The app from before it works with it applied | Rehearse on staging with `supabase/tests/rls/crm_meetings.sql` and `supabase/tests/rls/crm_people_not_scanners.sql` (it covers the grants of the functions this drops and makes again), then `db:apply`, then `npm run db:types` from production |
| `20261223030000_crm_coach_pages.sql` | **HOLD** (written 2026-12-22, applied to a local stack only) | Adds `crm_coaches.cell_phone` and three admin-only tables for what the schools' own staff pages say: `crm_school_pages`, `crm_coach_page_checks` and `crm_coach_proposals`. `crm_save_school_read` (service role only) saves one school's read; `crm_decide_coach_proposals` approves or skips, as the signed-in admin. Changes no data. **Order: after `20261223020000`, before the app that ships with it.** The app from before it works with it applied | Rehearse on staging with `supabase/tests/rls/crm_coach_pages.sql`, then `db:apply`, then `npm run db:types` from production |
| `20261223233000_new_tables_ask_for_access.sql` | **HOLD** (written 2026-12-23, applied to a local stack only) | New tables and views in `public` stop coming up with every right for signed-in users; each migration names what it gives. Tables that exist keep their rights and no row changes. The server's default stays. **Order: any time.** | Rehearse on staging with `supabase/tests/rls/new_tables_ask_for_access.sql`, then `db:apply` |
| `20261223040000_crm_competitors.sql` | **APPLIED to production 2026-12-23 (UTC): hold discharged (merged in #3168; staging rehearsal 51 of 51 pgTAP checks and VERIFY, rolled back; the `db-apply` workflow from main, PITR marker `2026-12-23T00:08:22.385Z`; ledger row recorded, VERIFY passed; staging brought along)** Was: HOLD | What schools use instead of GolfHelm, with the proof. Four new admin-only tables (`crm_competitors`, `crm_school_evidence`, `crm_school_answers`, `crm_school_names`), the view `v_crm_school_uses` that decides the word for a school and a product, `crm_school_key`, and `import_crm_competitor_research` (service role only). Touches nothing older and writes no data; the research is imported in the CRM afterwards, under Competitors. **Order: before the app that ships with it.** The app from before it works with it applied. It does not depend on `20261223030000` | Rehearse on staging with `supabase/tests/rls/crm_competitors.sql`, then `db:apply`, then `npm run db:types` from production |
| `20261223235000_three_missing_checks.sql` | **HOLD** (written 2026-12-23, applied to a local stack only) | Three checks the app already relies on, now in the database. A restrictive read policy on `golf_messages` (an admin reads only the conversations they are in; reported messages are read on the admin reports page), a trigger that leaves `golf_players.is_test` and `anonymized_at` to the server, and a trigger that lets only the account a baseball staff invitation was sent to accept it. All new: nothing is replaced, and no row is changed. **Order: either.** The app from before it works with it applied | Rehearse on staging with `supabase/tests/rls/three_missing_checks.sql`, then `db:apply` |
| `20261223060000_crm_demo_opens.sql` | **APPLIED 2026-12-23** (owner go; db-apply with held override, ledger row and VERIFY passed; staging in step) Was: HOLD. | Who opened the demo link in our email. New admin-only table `crm_demo_opens`, written by the server alone; `get_crm_coach_signs` also returns `demo_at` (dropped and made again: its columns change); `get_crm_meeting_path` gains the step `looked`. `v_crm_answers` is untouched, so a coach who only looked still gets follow-ups. Changes no data. **Order: before the app that ships with it.** The app from before it works with it applied | Rehearse on staging with `supabase/tests/rls/crm_demo_opens.sql`, then `db:apply` |
| `20261223090000_golf_account_suspensions.sql` | **HOLD** (written 2026-12-23, applied to a local stack only) | A platform admin can suspend an account: new admin-only table, `golf_is_suspended()`, and restrictive rules so a suspended account writes no message, reaction, vote or chat. Additive. The app works before and after it. | Rehearse on staging with `supabase/tests/rls/golf_account_suspensions.sql`, then `db:apply` |
| `20261223090200_golf_mark_unread_on_seat.sql` | **HOLD** (written 2026-12-23, applied to a local stack only) | `marked_unread_at` on the person's seat; reading a chat clears it. The app works before and after it. | Rehearse on staging with `supabase/tests/rls/golf_mark_unread_on_seat.sql`, then `db:apply` |
| `20261223090300_golf_group_rename_and_hand_over.sql` | **HOLD** (written 2026-12-23, applied to a local stack only) | Two functions: a coach in a group renames it; its maker hands it to another coach. The app works before and after it. | Rehearse on staging with `supabase/tests/rls/golf_group_rename_and_hand_over.sql`, then `db:apply` |
| `20261223090400_golf_message_edit_window.sql` | **HOLD** (written 2026-12-23, applied to a local stack only) | **Changes behaviour:** client edits are refused after 15 minutes; earlier words are kept and go when the message is deleted. The app works before and after it. | Rehearse on staging with `supabase/tests/rls/golf_message_edit_window.sql`, then `db:apply` |
| `20261223090500_golf_group_departures.sql` | **HOLD** (written 2026-12-23, applied to a local stack only) | Leaving a roster records the groups left, so their maker can add the person back. The app works before and after it. | Rehearse on staging with `supabase/tests/rls/golf_group_departures.sql`, then `db:apply` |
| `20261223090600_golf_conversation_read_scope.sql` | **HOLD** (written 2026-12-23, applied to a local stack only) | **Narrows a read:** a group's row is read by its members and maker; only the Team Channel by the whole team. The app works before and after it. | Rehearse on staging with `supabase/tests/rls/golf_conversation_read_scope.sql`, then `db:apply` |
| `20261223090700_golf_message_rules.sql` | **HOLD** (written 2026-12-23, applied to a local stack only) | **Changes behaviour:** the database trims words, refuses blank or over 5,000, sets the sent time, and refuses leaving a chat of two or the Team Channel. The app works before and after it. | Rehearse on staging with `supabase/tests/rls/golf_message_rules.sql`, then `db:apply` |
| `20261223070200_golf_practice_scores_published_format.sql` | **HOLD** (written 2026-12-22, run only on a local scratch Postgres 16) | PRAC-C16, PRAC-C17. A publish freezes each team drill's scoring on the version's cards (`scoreFormat`, null when unscored), and `golf_practice_plan_scored_drills` reads it there, the bank only for versions from before. `golf_practice_drill_result_record` refuses a player's score before the plan's own start (`practice_score_early`); coaches and make-ups are not limited. New `golf_practice_drill_result_dates(p_plans)` says when each result's practice was. No table, policy or row changes; the new function is granted to signed-in people only. **Order: only after its app half is live.** An older app has no words for `practice_score_early`, so a player's early score would be refused with no reason given; the new app works without this file. Mirrored in `supabase/schemas/`. | The release that carries the app half is live. Then rehearse on staging with `supabase/tests/rls/golf_practice_drill_results.sql`, then `db:apply` |
| `20261223150000_golf_all_day_replies_until_day_ends.sql` | **HOLD** (written 2026-12-23, not run anywhere) | HUB-C18. A player can answer an all-day event until midnight in the team's time zone after its last day. The guard from `20261203120000` closes replies 24 hours after the stored start, 7 PM Eastern on the first day. Replaces `helm_private.golf_event_attendance_player_guard()` with the same function apart from that rule, which moves to a new `helm_private.golf_replies_close_at()`. No table, policy, trigger or row changes. **Order: before the app change in the same pull request (#3165)**, which would otherwise offer a reply that the database refuses. Production's function matched the repo's on 2026-12-23 (read only); check again before applying. Test: `supabase/tests/rls/golf_all_day_replies_until_day_ends.sql`. | Waiting for the owner's yes. |
| `20261223190000_golf_team_members_joined_at.sql` | **HOLD** (written 2026-12-23, run on a local scratch copy of the schema only; rolled back there and applied again) | A player's join date is saved whichever way they came onto the team: `golf_team_members.joined_at` gets `now()` as its default. Rows with no date get the day their row was made: 103 of 114 on production, counted 2026-12-23. No rule, function or app change, and nobody is notified. **Order: none.** | Rehearse on staging with `supabase/tests/rls/golf_team_members_joined_at.sql` and `golf_team_members_coach_write_bounds.sql`, then `db:apply` |
| `20261223160000_golf_course_same_names.sql` | **HOLD** (written 2026-12-23, not run on any database) | One course under two spellings (Rounds). New table `golf_course_same_names`: a team's list of course names that mean the same course, or are known to differ. Read by the team's coaches and active players, added to and removed from by its coaches; no UPDATE; carries the demo write guard. Changes no round and nothing older. **Order: any time after the app that ships with it.** The app runs without it (an empty list, and no choice shown) | Rehearse on staging with `supabase/tests/rls/golf_course_same_names.sql`, then `db:apply`, then `npm run db:types` |
| `20261223170000_golf_round_corrections.sql` | **HOLD** (written 2026-12-23, not run on staging or live) | Lets a player ask to correct a hole of a posted round (RND-C18). New table `golf_round_corrections`: the hole and its shots as they were and as they should be, and the score either side. `request_golf_round_correction` changes a practice round at once and leaves one that counts in a team's qualifier or tournament waiting, whether or not the round itself carries a team; the team that is asked is the qualifier's, else the linked tournament's, else the round's. A round no team counts changes at once, on purpose: nobody could answer. The request says which shots and how many corrections of the hole the player was shown, and is refused when either has changed since, so a second device can't put an older hole over a newer correction. `decide_golf_round_correction` is the coach's yes or no, or the player taking it back. Either way the round's totals, strokes gained and stats are worked out again, and what the player wrote on each shot stays with that shot. Two new triggers, on `golf_rounds` and `golf_tournament_player_rounds`: a round a player corrected on their own needs a coach to become a team's qualifier or tournament round, or to be linked to a tournament round. `golf_player_unlink_rules()` is written again with one more row, so a player who deletes their account takes their corrections with them. No existing policy or grant changes, and no data. **Order: after `20261223043000` (it creates that function), and any time after the app that ships with it.** The app runs without it: a missing table reads as no corrections, and saving one says it is not available yet | Rehearse on staging with `supabase/tests/rls/golf_round_corrections.sql` and `golf_player_unlink_clears_everything.sql`, then `db:apply`, then `npm run db:types` |
| `20261223200000_golf_confirmed_squad_lock.sql` | **HOLD** (written 2026-12-23, applied to a local throwaway database only; rolled back there and applied again) | Once a coach confirms a squad, the database refuses a signed-in change to who is entered, the round courses, the coach’s picks, the squad size, the number of rounds or the qualifier’s own course until the squad is reopened. One new function and one new trigger on each of `golf_qualifiers`, `golf_qualifier_entries`, `golf_qualifier_round_courses` and `golf_qualifier_selections`. Only adds: no row, function, trigger or policy is changed or removed. Places on score aren’t covered, because the confirm writes them just after it sets the state. **Order: safe before or after the app that ships with it; after is better, so a coach always reads why.** | Rehearse on staging with `supabase/tests/rls/golf_confirmed_squad_lock.sql`, then `db:apply` |
| `20261223231000_golf_reads_end_with_the_team.sql` | **HOLD** (written 2026-12-23, run on a throwaway local database only: applied, undone, applied again) | REC-C49 and the round part of REC-C43. Adds one function, `golf_organization_is_current`, and two restrictive reading rules: a player who was removed no longer reads the program's rows in `golf_coaches`, and a coach reads a `golf_round_stats_cache` row only for a round `golf_readable_round_ids()` lists. Drops, replaces and overwrites nothing: every rule that is there stays and still has to pass. Changes no row. **Order: any, before or after the app.** Test: `supabase/tests/rls/golf_reads_end_with_the_team.sql`. | Rehearse on staging with its test, rolled back, then `db:apply` |

## Why `20260528011000` is obsolete rather than pending

It revokes `UPDATE (status, dismissed, resolved_at, metadata, lifecycle_state)`
on `golf_coach_insights` from `authenticated`, intending to leave players able
to write only `acknowledged_at` and `dismissed_at`.

`dismissInsight` — a live coach action at
`src/app/golf/actions/intelligence-dashboard.ts:548`, running under the
**user-scoped** client — writes `dismissed`, `status` and `lifecycle_state`.
Applying this revoke fails that statement with `42501`.

That is not hypothetical. The `DS-1` comment immediately above that call records
the same failure already happening once, for `updated_at`: *"the `authenticated`
role has no UPDATE privilege on that column … so including it made Postgres
reject the whole statement with 42501 before RLS was even evaluated —
dismissInsight always failed."*

**Stamping it would be worse than leaving it.** A ledger row asserts the revoke
happened. It did not, and no future audit would look again.

The intent is still right — a player should not be able to write `status`,
`lifecycle_state` or `metadata`. The mechanism cannot express it: coaches and
players share the `authenticated` role, and a column grant cannot tell them
apart. The fix is a design change (route player-side mutation through a
`SECURITY DEFINER` RPC, then revoke direct UPDATE), not a reconciliation step.

Measured 2026-08-19: `golf_coach_insights` has RLS enabled with 6 policies, all
targeting `authenticated` and **none** targeting `anon` — so the migration's
`REVOKE ... FROM anon` half addresses grants that no policy makes reachable.
That half is defence in depth, not an exposure.

| `20260903180000_helm_debug_db_error_events.sql` + `20260903180100_helm_debug_db_health_samples.sql` + `20260903180200_helm_debug_db_stat_deltas.sql` + `20260903180300_helm_debug_observability_retention.sql` | **APPLIED 2026-09-03 — R3 — hold discharged** | Four new `helm_debug` tables (`db_error_events`, `db_health_samples`, `db_stat_deltas`, `db_stat_prior_state`) plus SECURITY DEFINER facades (`record_db_error_event`, `helm_debug_db_health_snapshot`/`record_db_health_sample`, `helm_debug_stat_statements_snapshot`/`record_db_stat_snapshot`, `helm_debug_prune_observability`) and grant changes on the `helm_debug` schema — same privileged shape as `20260825200811`/`20260826010000`. Same isolation pattern as those two: schema revoked from public/anon/authenticated, EXECUTE granted service_role-only on every facade, ACL tripwire in each file, no direct table grant to any role (confirmed against production 2026-09-03 that even `service_role` lacks `USAGE` on `helm_debug` — access is mediated entirely by the facades). All four files are purely additive (`create schema/table/index if not exists`, `create or replace function`) and touch no existing table, function, or grant outside this new surface — no golf_*/baseball_* object, no change to `helm_debug.trace_runs`/`trace_steps`/`helm_debug_prune`. `db-migration-reviewer` review has **not** been requested. Apply in file order (error_events, health_samples, stat_deltas, retention — the retention function references all three preceding tables by name only inside PL/pgSQL, so `CREATE FUNCTION` itself would succeed out of order, but calling it before the tables exist fails at execution time). Cron routes calling these RPCs (`src/app/api/cron/db-health-sampler`, `db-stat-delta`) degrade cleanly while unapplied, following the exact `isMigrationNotAppliedError` pattern `src/app/api/cron/helm-debug-prune/route.ts` already uses (`PGRST202`/`42883`/`42P01`/`3F000` → 200 no-op, not a failed job run). **Owner-authorised apply 2026-09-03 (~13:0xZ) through the Supabase Management API `POST /v1/projects/<prod>/database/query`, in file order, each file's own ACL tripwire passing.** Verified against the LIVE catalog, not the response: the four tables exist in `helm_debug`; `information_schema.role_table_grants` returns ZERO rows for `anon`/`authenticated`/`public` on that schema; `pg_namespace.nspacl` for `helm_debug` is `postgres=UC/postgres` alone; all nine facades carry `proacl` `postgres=X/postgres,service_role=X/postgres` and nothing else. Ledger stamped: `supabase_migrations.schema_migrations` now carries versions `20260903180000`, `20260903180100`, `20260903180200`, `20260903180300` with their statements. Smoke-tested live: `helm_debug_db_health_snapshot()`, `helm_debug_read_db_health_history(5)`, `helm_debug_read_db_error_events(5,null,null)` and `helm_debug_prune_observability(90,90,90,90)` all return; `helm_debug_stat_statements_snapshot(5)` FAILED `42P01` on first call and is fixed by `20260903190000` (next row) — see it before assuming the delta collector ever worked. | 2026-09-03 |
| `20260905091000_baseball_timeline_event_acks_user_id_columns.sql` | **OBSOLETE** | **Retired 2026-11-27 (owner go: "Apply what needs to be applied and retire what needs to be retired", chat 2026-11-27).** Its replacement `20260923000000_baseball_timeline_event_acks_contract_repair.sql` is in the production ledger (read 2026-11-27), so this file must never be applied. Was: HOLD, superseded. Found by `db-drift.yml`'s daily production-drift check (5 consecutive failures, 2026-08-31 -> 2026-09-04). `src/app/baseball/actions/timeline-acks.ts` dual-writes `user_id`/`acknowledged_at` alongside the real `acked_by`/`acked_at` columns and then selects `acknowledged_at` back — but production has no `user_id`/`acknowledged_at` columns at all (confirmed live 2026-09-05). Held because whether this is actually causing acknowledgement writes to fail in production (versus PostgREST silently tolerating the extra keys) was not confirmed — see the file's header for what to check first. **2026-09-23: confirmed and corrected by independent `db-migration-reviewer` pass** — `query_logs` against `edge_logs` (24h window, project `qmnssrrolpinvwjjnufo`) shows exactly 40 requests to `/rest/v1/baseball_timeline_event_acks`, EVERY one a `GET` returning `400`/`PostgREST; error=42703`, and ZERO `POST`/`PATCH`/`DELETE` requests in that window — these are `getMyTimelineAcknowledgements`'s READ path (`.eq('user_id', ...)`), not the acknowledge/write path, which was not exercised in this window at all (consistent with the table's 0 rows). Had a write been attempted against the current schema it would fail differently, with PostgREST's `PGRST204` ("could not find column in schema cache") rather than Postgres's raw `42703` — both paths are broken by the same missing columns, and this migration's replacement closes both. This file stays HELD **as written** — do not apply it — because its `user_id uuid REFERENCES auth.users (id)` takes a lock on the shared `auth.users` table (also written by Golf signups) that a table with zero rows and an existing `acked_by` FK to the same target does not need. `20260923000000_baseball_timeline_event_acks_contract_repair.sql` is the reviewed replacement: same column additions, no second `auth.users` FK, an added visibility EXISTS gate on INSERT/UPDATE (an independent review pass 2026-09-23 found the first draft's actor-only WITH CHECK let a caller forge `team_id`/`player_id` to ack another team's event, or a player ack a `staff_only` event — closed by requiring the row's `(timeline_event_id, team_id, player_id)` to match a `baseball_player_timeline_events` row the caller can actually see), and the DELETE policy production has never had (confirmed via live `pg_policies` 2026-09-23 — there was no DELETE policy at all, so `withdrawTimelineAcknowledgement` has always been RLS-denied). **Separately, the ledger itself is unreliable for this table**: `list_migrations` carries a row at version `20260624000430` named `baseball_timeline_event_acks` — exactly this file's own version+name — yet NONE of the file's effects match the live catalog: no `user_id`/`acknowledged_at` columns (as this row already establishes), no `baseball_timeline_acks_*`-named policies (production's are `baseball_timeline_event_acks_*`), and no `baseball_timeline_event_acks_event_user_key` unique constraint (production's is `..._timeline_event_id_acked_by_key`). `list_migrations` also carries a SECOND, unexplained row at version `20260624202254` whose `name` is `20260624000430_baseball_timeline_event_acks` — i.e. it embeds this file's own original version+name inside its `name` field rather than being an independently named migration, which looks like a `supabase migration repair`-style ledger backfill for this same file rather than a second file ever running. `git log --follow` on `20260624000430_baseball_timeline_event_acks.sql` shows exactly one commit (2026-06-24) — the committed content has not changed since, so what's on disk today is what any of these ledger rows would have run if they ran this file's tracked text. That text opens with `CREATE TABLE IF NOT EXISTS baseball_timeline_event_acks (...)`, which — if production already had a table under this name in the older, incompatible shape at apply time — would explain the table-shape mismatch the same way `20260905092000`'s header documents for `baseball_pitch_events`/`baseball_workload_events` (a pre-existing table makes a `CREATE TABLE IF NOT EXISTS` a full no-op). It does NOT by itself explain why this file's separate, unconditional `ALTER TABLE ... ADD COLUMN IF NOT EXISTS user_id uuid` / `... acknowledged_at timestamptz` statements — which are not gated on the table not existing — never took effect live. Whether that's a second no-op this reconciliation hasn't traced, an out-of-band apply of different SQL than what's committed, or a ledger row stamped without ever executing this file's DDL was not resolved here; flagging it as open rather than asserting a specific cause. **File deleted 2026-12-23 (owner go: "delete the never apply files"); it is in git history.** | 2026-09-05, superseded 2026-09-23 |
| *(data divergence, not a schema gap — no migration)* `admin_allowlist` vs. `users.role='admin'` | **INVESTIGATE, not a migration — diagnostic + template prepared as O7** | `db-drift.yml`'s "admin_allowlist and users.role=admin stay in sync" check has failed the same 5 runs: 1 `admin_allowlist` user no longer has `users.role='admin'` in production — read live via the check's own query, not independently re-run here (no `execute_sql` access in this reconciliation's read-only Supabase MCP). Admin RPCs still work for that user via `is_super_admin()`, so nothing is broken today, but the divergence itself needs an owner decision: was the demotion intentional (in which case remove the stale `admin_allowlist` row) or accidental (in which case restore `users.role='admin'`)? Neither this reconciliation nor a migration file can make that call — it needs identifying WHICH user and why. **2026-09-05 follow-up: the id was never captured anywhere in this repo's evidence trail** (the drift check's own query returns only a count, never a row) — see "Owner actions, prepared" below, action O7, for the read-only SELECT that identifies it and the templated UPDATE the owner fills in afterward. | 2026-09-05 |
| `20260730030000_avatars_storage_bucket_rls.sql` | **VERIFIED LIVE 2026-12-21** (read-only: all four avatar policies exist on `storage.objects`, one per command, with the names in the file; nothing to apply). Was: UNVERIFIED | The file's own header says "NOT APPLIED BY THE AUTHOR. Production already has all five objects" — written to describe a state its author believed already existed, not applied and not independently confirmed at write time. This reconciliation does not relabel it local-only or applied either, for the same reason: `storage.objects` is outside every `public`-schema read this reconciliation's tools (`list_tables`, `get_advisors`) can see, so neither claim can be checked from here. **Prepared owner query** (read-only, `storage` schema): `SELECT policyname, cmd FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname ILIKE '%avatar%';`. **What "verified" looks like**: exactly four rows — one each for `cmd` = `SELECT`, `INSERT`, `UPDATE`, `DELETE` — matching the four policy names in the file (`Avatars accessible to authenticated`, `Users can upload their own avatar`, `Users can update their own avatar`, `Users can delete their own avatar`). Fewer than four, or a `cmd`/predicate that doesn't match the file, means production and this file have diverged and the file needs a follow-up, not a status flip to APPLIED. | 2026-09-05 |

## Local files with no ledger row — classification

The 2026-09-05 A3c reconciliation compared every `supabase/migrations/*.sql`
version stamp against a fresh `list_migrations` read (project
`qmnssrrolpinvwjjnufo`, 871 rows) rather than reusing an earlier session's
numbers. **44 local files have no ledger row.** Of those, 14 are already
discussed above — in the register, in "Applied directly, no file," or in the
2026-09-05 HOLD rows — and are not repeated here. The other **30** had no
discussion anywhere in this file until now. This section closes that gap.

Classification and evidence are carried over from the prior audit
(`scratchpad/exec/details-supabase-for-a3c.md` §2(a)) where that audit already
did the fuzzy-name-matching work; **every row this session's tools could
independently re-check is re-verified against the LIVE catalog below, not
just re-quoted.** Six rows carried an explicit "VERIFIED LIVE" tag and were
re-checked with `list_tables` (verbose, schema `public`) this session:
`golf_team_settings.sg_baseline`, `golf_pga_standards.tour`,
`baseball_player_stats.source_external_id`,
`baseball_team_coach_staff.bio`/`.phone`, and
`baseball_timeline_event_acks.team_id`/`.player_id` are all still present,
exactly as claimed — **no disagreement between the prior audit and the live
catalog was found.** A seventh, `20260801000000_crm_signal_spine` (creates two
VIEWs), could not be re-checked the same way — `list_tables` enumerates
tables, not views — so that one row states the limitation rather than a
re-confirmation; see its own row below.

Classification legend (same as the source audit): **APPLIED-ELSEWHERE** = the
migration's effect is live in production under a different filename/version
stamp; **LOCAL-ONLY** = a self-described reconciliation aligning a
from-scratch build to production, not a pending change; **UNRESOLVED** = no
strong signal either way from read-only tools.

| Version | Name | Classification | Evidence | Closes |
|---|---|---|---|---|
| `20260526070000` | `widen_insight_type_check_for_v3_generators` | APPLIED-ELSEWHERE (folded into baseline) | Token-fuzzy match (0.67) to pre-baseline `20260422100002_widen_insight_type_check_for_categories`; file's own header says the table it alters doesn't exist until the baseline runs. | Nothing. |
| `20260526180000` | `fix_v3_goals_suggestions_rls` | **SUPERSEDED — never apply or stamp** (2026-12-11: the file is a no-op NOTICE with no VERIFY; `20260528010000` carries the fix). Was: **NOT IN PRODUCTION** (corrected 2026-10-28; was APPLIED-ELSEWHERE, folded into baseline, low-medium confidence) | Companion file `20260528010000` says "after the production baseline creates golf_goals"; live `golf_goals` carries exactly one `goals_coach_create`/`goals_coach_view` policy pair (performance advisor's `multiple_permissive_policies` finding), consistent with only one of the sibling pair's effect surviving. **File deleted 2026-12-23 (owner go: "delete the never apply files"); it is in git history.** | Nothing. **Correction 2026-10-28:** production does NOT carry this file's policies: `goals_coach_create` has no active-membership check and `golf_goal_suggestions` still has the single `player_own` ALL policy. Needs a forward fix; see docs/operations/2026-10-28-prod-drift-capture.md. |
| `20260528010000` | `reapply_v3_goals_suggestions_rls` | **APPLIED 2026-12-12 to production** (merged in #2851; staging rehearsal passed — verify 2/2, a coach goal for another team's player refused, players cannot insert or delete suggestions; `scripts/db/apply.mjs` VERIFY 2/2, ledger recorded). Was: **APPLY AFTER MERGE** (2026-12-11: db-migration-reviewer verdict apply; production `goals_coach_create` lets a coach create a goal for a player outside the team, confirmed on the local stack; VERIFY lines and a 3 s lock timeout added). Was: **NOT IN PRODUCTION** (corrected 2026-10-28; was APPLIED-ELSEWHERE, same evidence as the row above) | A second literal `CREATE POLICY goals_coach_create` would raise `duplicate_object` if the first had already run, so at most one of the two ever ran standalone; the live single-policy state is consistent with either. | Nothing. **Correction 2026-10-28:** production does NOT carry this file's policies: `goals_coach_create` has no active-membership check and `golf_goal_suggestions` still has the single `player_own` ALL policy. Needs a forward fix; see docs/operations/2026-10-28-prod-drift-capture.md. |
| `20260528012000` | `relock_crm_admin_rpcs` | APPLIED-ELSEWHERE (medium confidence) | Token-fuzzy match (0.60) to two ledger rows: `20260703154427_crm_rpcs_admin_gate` and `20260704110000_crm_rpcs_admin_gate`. | Nothing. |
| `20260605040000` | `reaffirm_golf_rounds_update_grants` | APPLIED-ELSEWHERE (medium confidence) | Fuzzy match (0.43) to `20260603040000_grant_update_golf_rounds_authenticated`. | Nothing. |
| `20260606190000` | `fix_fairway_denominator` | APPLIED-ELSEWHERE (medium confidence) | Fuzzy match (0.40) to `20260607003641_fix_fairway_denominator_recompute_round_totals`, same week, same fix. | Nothing. |
| `20260606200000` | `converge_legacy_round_sg` | APPLIED-ELSEWHERE | Fuzzy match (0.57) to `20260607011107_converge_legacy_calc_round_sg_with_recalculate`. | Nothing. |
| `20260607200000` | `per_team_sg_baseline` | **APPLIED-ELSEWHERE — VERIFIED LIVE** | Fuzzy match (0.80) to `20260607173102_per_team_sg_baseline_setting`; `golf_team_settings.sg_baseline` re-confirmed present via `list_tables` 2026-09-05 (alongside `sg_benchmark_level`). | Nothing. |
| `20260609230000` | `v3_gender_scoped_sibling_cohorts` | APPLIED-ELSEWHERE | Split across two ledger rows: `20260610011939_..._round_metrics` and `20260610012012_..._shot_metrics` (0.67 each). | Nothing. |
| `20260610150000` | `notification_type_event_updated_pattern` | APPLIED-ELSEWHERE | Fuzzy match (0.83) to `20260610143246_calendar_notification_type_event_updated_pattern`. | Nothing. |
| `20260610170000` | `seed_lpga_standards` | **APPLIED-ELSEWHERE — VERIFIED LIVE** | Fuzzy match (0.75) to `20260613123125_seed_lpga_standards_pk_fix`; `golf_pga_standards.tour` re-confirmed present via `list_tables` 2026-09-05. | Nothing. |
| `20260621170000` | `retire_stranded_predictions` | **CLOSED 2026-12-21 — nothing to apply** (query 1 returned 0 stranded rows). Was: UNRESOLVED | Pure one-time `UPDATE` backfill retiring ~623 stranded `golf_predictions` rows (`due_date <= created_at::date`, `validated_at IS NULL`); no CREATE/ALTER, no fuzzy ledger match, no schema footprint `list_tables` can confirm. | Verification query 1 below. |
| `20260623131038` | `harden_crm_view_and_recruit_doc_functions` | **VERIFIED LIVE 2026-12-21** (query 2: `security_invoker=true`, both functions pinned). Was: UNRESOLVED | Sets `security_invoker = true` on view `v_crm_coaches_by_school` and pins `search_path` on two `golf_recruit_documents_*` trigger functions, each guarded by an existence check so re-running is a safe no-op; no fuzzy match; neither independently confirmable from `list_tables`/`get_advisors` alone. | Verification query 2 below. |
| `20260624000082` | `baseball_staff_display_and_invite_columns` | APPLIED-ELSEWHERE (medium confidence) | Fuzzy match (0.50) to `20260701002000_baseball_staff_capability_columns`. | Nothing. |
| `20260624001200` | `baseball_import_source_external_id` | **APPLIED-ELSEWHERE — VERIFIED LIVE** | Header's "NOT APPLIED by this agent" is authoring boilerplate ("I wrote it, someone else applied it"), not a hold marker; `baseball_player_stats.source_external_id` re-confirmed present via `list_tables` 2026-09-05. | Nothing. |
| `20260625000040` | `baseball_staff_display_scope_columns` | **APPLIED-ELSEWHERE — VERIFIED LIVE** | Same boilerplate phrase; `baseball_team_coach_staff.bio` and `.phone` re-confirmed present via `list_tables` 2026-09-05. | Nothing. |
| `20260625000070` | `baseball_performance_indexes` | APPLIED-ELSEWHERE (superseded by v2) | Same boilerplate phrase; exact token match (1.00) to `20260625113634_baseball_performance_indexes_v2`. | Nothing. |
| `20260625000080` | `helm_lifting_backfill_from_baseball` | **OBSOLETE — never apply** (2026-12-21: the `baseball_lift_*`, `baseball_strength_*` and `baseball_readiness_*` tables it copies from no longer exist in production; Lift Lab holds its own data). Was: UNRESOLVED | Idempotent (`ON CONFLICT DO NOTHING` on `legacy_baseball_id`) 22-table dependency-ordered copy from `baseball_lift_*`/`baseball_strength_*`/`baseball_readiness_*`/etc. into `helm_lifting_*`; pure data backfill, no schema footprint, weak fuzzy match only (0.38). **File deleted 2026-12-23 (owner go: "delete the never apply files"); it is in git history.** | Verification query 3 below. |
| `20260702100100` | `baseball_event_acks_policy_restore` | APPLIED-ELSEWHERE (medium-high confidence) | Fuzzy match (0.67) to `20260702034631_baseball_event_acks_restore_policies` (word-reordered name); corroborated by `baseball_event_acknowledgements` **not** appearing in the live `rls_enabled_no_policy` advisor list even though the file's own header says it was "LOCKED OUT in prod: RLS enabled, ZERO policies" as of 2026-07-02 — the lockout is gone today. | Nothing. |
| `20260730020000` | `auth_user_created_trigger` | **VERIFIED LIVE 2026-12-21** (query 4: the trigger exists and is enabled). Was: UNRESOLVED | The file's own header states it read `pg_get_triggerdef` live from production on 2026-07-30 and found `on_auth_user_created` already present on `auth.users`; `auth.users` is outside `list_tables(schemas=["public"])`'s scope, so this session could not independently re-confirm it. | Verification query 4 below. |
| `20260730040000` | `baseball_team_members_select_recursion` | APPLIED-ELSEWHERE — file confirms it itself | Exact token match (1.00) to `20260625204205_fix_baseball_team_members_select_recursion`; the file's own header states "Production does not [recurse], because it was fixed out of band." | Nothing. |
| `20260801000000` | `crm_signal_spine` | APPLIED-ELSEWHERE — VERIFIED LIVE, but **not by this session's tools** | Creates views `v_crm_coach_activity` and `v_crm_coach_signal_summary`; the prior audit confirmed both live via the `pg_graphql_authenticated_table_exposed` advisor list, which enumerates views. `list_tables` enumerates tables only, so this session could not re-run that check — recorded as a tooling limitation, not a disagreement; nothing found this session contradicts the prior finding. | Nothing (re-verify via an advisor read, not `list_tables`, if ever needed). |
| `20260807030300` | `baseball_conversations_recursion_and_tenant_binding` | APPLIED-ELSEWHERE | Fuzzy match (0.67) to `20260807044402_baseball_conversations_fix_recursion_and_tenant_bind` (same day). | Nothing. |
| `20260807030400` | `gate_qualifier_leaderboard` | APPLIED-ELSEWHERE | Fuzzy match (0.50) to `20260807044633_gate_qualifier_leaderboard_and_revoke_anon_effectiveness` (same day, expanded scope). | Nothing. |
| `20260807060000` | `retype_orphaned_class_events` | APPLIED-ELSEWHERE | Fuzzy match (0.80) to `20260807113440_retype_orphaned_class_events_as_class`. | Nothing. |
| `20260807080000` | `golf_dm_join_requires_creator` | APPLIED-ELSEWHERE | Fuzzy match (0.71) to `20260807163532_golf_dm_join_requires_creator_not_team` (same day refinement). | Nothing. |
| `20260825153105` | `permit_completed_round_sg_recalculation` | **CLOSED 2026-12-21** (in the ledger; query 5 returned `true`). Was: UNRESOLVED — likely redundant | Self-patching `DO` block: reads the live `pg_get_functiondef` of `public.recalculate_round_strokes_gained(uuid)` and no-ops (`RETURN`) if the companion `20260823235000_allow_derived_stats_cache_updates.sql` (confirmed applied — file and ledger row both exist at that version) already granted the same `helm.golf_lifecycle_write = 'stats_cache'` capability; cannot tell from outside whether this file separately ran. | Verification query 5 below. |
| `20260825222432` | `reconcile_baseball_timeline_ack_contract` | **CORRECTED 2026-09-23 — LOCAL-ONLY, NEVER RAN LIVE (was mislabeled "VERIFIED LIVE")** | `reconcile_*` name; `baseball_timeline_event_acks.team_id` and `.player_id` re-confirmed present via `list_tables` 2026-09-05 (alongside `acked_by`/`acked_at`) — and `user_id`/`acknowledged_at` re-confirmed ABSENT, consistent with the `20260905091000` HOLD row above. The prior "VERIFIED LIVE" label overstated that finding: `team_id`/`player_id`/`acked_by`/`acked_at` being present is evidence an EARLIER migration created them, not that THIS file ran — this file's own effect is a set of policies (`baseball_timeline_acks_select`/`_insert`/`_update`/`_delete`) and NOT NULL constraints, and neither is live. Live `pg_policies` read 2026-09-23 (project `qmnssrrolpinvwjjnufo`) shows production's actual policy names are `baseball_timeline_event_acks_select`/`_insert`/`_update` (note "_event_") with NO `_delete` policy at all — none of those names or that gap match what this file creates. Production's `unique (timeline_event_id, acked_by)` constraint is also unnamed the way this file's `DO` block checks for. This file is a from-scratch local-replay reconciliation only; its 2026-09-23 successor for the live gap is `20260923000000_baseball_timeline_event_acks_contract_repair.sql` (see the `20260905091000` row above). | Nothing to close in production; superseded for the live gap by `20260923000000`. |
| `20260825223149` | `reconcile_baseball_event_telemetry_production_contract` | **CORRECTED 2026-09-23 — MIXED, not purely LOCAL-ONLY** | `reconcile_*` name, same family as the row above; the prior "LOCAL-ONLY" label (given without independent column verification — this session's earlier re-verification pass was scoped to rows tagged "VERIFIED LIVE" or "UNRESOLVED," and this one carried neither) is only half right. This file is the FULLER version of the same fix `20260905092000_baseball_elite_stat_event_columns_gap.sql` now carries narrowly: both add `baseball_pitch_events.batter_id`/`.pitch_type_classified`/`.is_called_strike`/`.count_state` and `baseball_workload_events.count`/`.high_intent_count` — columns confirmed ABSENT from production via `information_schema.columns` 2026-09-23, the exact live gap `20260905092000` (now APPROVED, see its row above) closes. THIS file, applied as-is against production, would NOT be a no-op for those six columns. It genuinely IS local-only for its other two changes: `baseball_pitch_events.player_id` (confirmed PRESENT live 2026-09-23 — a pre-elite-model legacy column `20260624000080` never defined, so a fresh replay needs this file to add it, but production already has it) and its data backfills from the legacy `pitch_type`/`called_strike`/`pitcher_id`/`pitch_count`/`throw_count` columns into the new ones (backfill logic `20260905092000` deliberately omits — see that file's own header). Net: keep this file local-only (it is not queued for a production apply, and `20260905092000` is the reviewed path for the shared column gap), but do not cite it as evidence of a live no-op again. | Column gap closed by `20260905092000`; `player_id`/backfill parts remain local-only by design. |
| `20260825235900` | `revoke_anon_from_secdef_admin_helpers` | LOCAL-ONLY | Not `reconcile_`-named, but content is explicit that production already satisfies the intent; targets `log_crm_stage_transition()` and `unresolve_admin_event(uuid[])`, both of which the security advisor's `authenticated_security_definer_function_executable` list showed as `authenticated`-executable (this file closes `anon` access on a fresh LOCAL build only). **Corrected 2026-09-05:** this row previously said `authenticated` access was "intended and unaffected" for both names — that overstated a scope decision (this migration never attempted to touch `authenticated`) as a reviewed finding (that `authenticated` is needed). Per-function re-check in "Advisor warnings, classified" below: `log_crm_stage_transition` is a pure trigger function and IS now revoked by `20260905100000_revoke_secdef_execute_from_authenticated.sql`; `unresolve_admin_event` is left granted, but for documented future admin-console wiring, not because it was "intended by design" here. | See `20260905100000` row below. |

**No disagreement between the prior audit and the live catalog.** Every
column this session independently re-checked against `list_tables` matched
what the audit claimed. The one row that could not be re-checked
(`20260801000000_crm_signal_spine`) is a tooling gap (views vs. `list_tables`
tables-only), not a finding of drift.

### Verification queries for the 5 UNRESOLVED rows

**1 — `20260621170000_retire_stranded_predictions.sql`:**

```sql
SELECT count(*) AS still_stranded
FROM public.golf_predictions
WHERE due_date IS NOT NULL AND created_at IS NOT NULL
  AND due_date <= (created_at::date)
  AND validated_at IS NULL;
```

`0` means either the backfill already ran or nothing was ever stranded;
`> 0` means it genuinely has not.

**2 — `20260623131038_harden_crm_view_and_recruit_doc_functions.sql`:**

```sql
SELECT relname, reloptions FROM pg_class WHERE relname = 'v_crm_coaches_by_school';

SELECT proname, proconfig FROM pg_proc
WHERE proname IN ('golf_recruit_documents_assert_same_team', 'golf_recruit_documents_touch_updated_at')
  AND pronamespace = 'public'::regnamespace;
```

`reloptions` containing `security_invoker=true`, and `proconfig` containing
`search_path=public,pg_temp`, confirm this file already applied.

**3 — `20260625000080_helm_lifting_backfill_from_baseball.sql`:**

```sql
SELECT count(*) AS backfilled_baseball_athletes
FROM public.helm_lifting_athletes
WHERE sport = 'baseball' AND legacy_baseball_id IS NOT NULL;

SELECT count(DISTINCT p.id) AS eligible_baseball_players
FROM public.baseball_players p
JOIN public.baseball_team_members btm ON btm.player_id = p.id
JOIN public.baseball_teams t ON t.id = btm.team_id
WHERE t.organization_id IS NOT NULL AND btm.status = 'active';
```

Roughly equal counts mean the backfill ran; `backfilled_baseball_athletes = 0`
against a nonzero eligible count means it did not.

**4 — `20260730020000_auth_user_created_trigger.sql`:**

```sql
SELECT tgname, pg_get_triggerdef(oid) AS definition, tgenabled
FROM pg_trigger
WHERE tgrelid = 'auth.users'::regclass
  AND tgname = 'on_auth_user_created';
```

One row with `tgenabled <> 'D'` confirms production already has it — this
file stays a from-scratch-build fix, not a pending production change.

**5 — `20260825153105_permit_completed_round_sg_recalculation.sql`:**

```sql
SELECT pg_get_functiondef('public.recalculate_round_strokes_gained(uuid)'::regprocedure)
       LIKE '%helm.golf_lifecycle_write%stats_cache%' AS already_covered;
```

`true` means the capability is live in production today — whether from this
file, its companion `20260823235000`, or both is not distinguishable from
outside, and per the file's own comment, applying this one on top is harmless
either way.

## Applied directly, no file (2026-09-05 reconciliation)

The 2026-09-05 ledger reconciliation cross-checked all 358 migration files
against the 871-row production ledger. 41 files had no ledger row (32 resolve
to a file authored under a different name/version stamp — benign, not listed
here) and 314 ledger rows had no file (271 resolve the same way; 28 more via
fuzzy/same-day name matching). The remainder — **15 rows with no plausible
file match at all** — read as one-off direct-apply hardening or data sweeps
that never got a committed file. Three of the fifteen are the golf-messaging
change this same reconciliation gave files to (see
`20260904103000_golf_message_reactions.sql` and
`20260904160000_golf_messaging_structured.sql`, plus
`20260904120000_golf_messages_reply_to.sql` for the closely-related 16th row
noted below) — listed here anyway for a complete record of what the audit
found, with their new status noted.

| Ledger version | Ledger name | What the name says it did | File status |
|---|---|---|---|
| `20260527190000` | `harden_public_rpc_grants` | Tightened grants on one or more public RPCs. | No file. |
| `20260607162823` | `calculate_round_sg_gender_aware` | Part of the same-day gender-aware strokes-gained cluster (`20260607170000_gender_aware_strokes_gained.sql` is the closest filed sibling). | No file. |
| `20260610155053` | `golf_teams_season_active_email_gate` | Plausibly gates an email send on `golf_teams.season_active` (confirmed live 2026-08-25 by `20260825212613_reconcile_golf_team_season_active_production_contract.sql`). | No file. |
| `20260617023458` | `add_division_levels_d1_naia_juco` | Adds NCAA division labels (D1/NAIA/JUCO); corroborated by `20260825211909_reconcile_ncaa_division_production_contract.sql`'s claim that production already had these labels. | No file. |
| `20260617165330` | `crm_engagement_revoke_default_grants` | Revoked a default-privilege grant on CRM engagement objects. | No file. |
| `20260621220953` | `chat_message_status` | Added a status column/enum to a messaging table (pre-dates this week's golf-messaging work by ~2.5 months). | No file. |
| `20260701182842` | `baseball_teams_program_type_backfill_prod` | The `_prod` suffix names this as a one-off production data backfill on `baseball_teams.program_type`, not a schema change meant to have a file. | No file — by its own name, likely never meant to. |
| `20260703195259` | `supabase_drift_fixes_and_function_relation_guard` | A drift-fix sweep plus a relation guard on one or more functions. | No file. |
| `20260703212357` | `advisor_low_risk_hardening_20260703` | Date-stamped in its own name — a same-day sweep applying low-risk Supabase-advisor findings. | No file. |
| `20260729173447` | `baseball_messages_drop_self_comparison_policies` | Dropped one or more RLS policies on `baseball_messages` that compared a row to itself (a common self-referential-policy-recursion fix pattern in this repo, e.g. `20260625204205_fix_baseball_team_members_select_recursion`). | No file. |
| `20260729175000` | `revoke_anon_execute_on_definer_rpcs` | Revoked `anon` EXECUTE on one or more SECURITY DEFINER RPCs — the exact hardening class `shipping.md` §4 calls out repeatedly. | No file. |
| `20260729175027` | `revoke_public_execute_on_crm_trigger_fn` | Revoked `PUBLIC` EXECUTE on a CRM trigger function (closing the public-schema default-privilege auto-grant this repo's view/function migrations otherwise always state explicitly). | No file. |
| `20260803152021` | `helm_lifting_coaches_insert_own_in_editable_org` | Added or restated an INSERT policy letting a lifting coach insert their own row within an org they can edit. | No file. |
| `20260904103000` | `golf_message_reactions` | Created `golf_message_reactions`. | **Now reconstructed** — `20260904103000_golf_message_reactions.sql` (this reconciliation). |
| `20260904160000` | `golf_messaging_structured` | Added `golf_messages.kind`/`.payload`/`.pinned_at`/`.pinned_by` and created `golf_message_responses` (this file's own best-effort split — see its header). | **Now reconstructed** — `20260904160000_golf_messaging_structured.sql` (this reconciliation). |

A 16th row, `20260904120000_golf_messages_reply_to`, scored only a 0.33 fuzzy
match against an unrelated file and is functionally in this same "no file"
bucket, even though it fell just outside the audit's top-15 cut. It is the
third of the three 2026-09-04 golf-messaging rows and is **also now
reconstructed** — `20260904120000_golf_messages_reply_to.sql` (this
reconciliation) — adding `golf_messages.reply_to_id` and creating
`golf_message_mentions`.

None of the twelve still-unreconstructed rows above were verifiable against
the live catalog with the read-only tools this reconciliation had (most are
grant/policy changes, which `list_tables`/`get_advisors` do not enumerate in
enough detail to confirm or refute a specific historical grant). They are
recorded here as a complete accounting of the ledger, not as a claim that any
of them needs a follow-up migration file — per this file's own pattern
elsewhere (the 13-row and 271-row same-migration-different-stamp findings),
"no committed file" for a small, self-contained, already-applied change is
this repo's normal drift pattern, not evidence of a problem.

**2026-09-05 A3b follow-up — the three golf-messaging files independently
re-checked against the live catalog** (`list_tables`, verbose, project
`qmnssrrolpinvwjjnufo`, and `list_migrations`, both read fresh in this
follow-up session, not reused from A3's own read): all three live tables
(`golf_message_mentions`, `golf_message_reactions`, `golf_message_responses`)
exist exactly once each across the three files, every column/nullability/
default/CHECK/FK in each file matches the live catalog byte-for-byte (down to
`mentioned_user_id` being nullable and `kind`'s CHECK array), and no file
describes a table absent from the catalog. `list_migrations` confirms all
three ledger rows (`20260904103000 golf_message_reactions`,
`20260904120000 golf_messages_reply_to`, `20260904160000
golf_messaging_structured`) exist under exactly those names, and confirms
`20260903190000`/`20260903193000` (O6(a) above) genuinely have no row under
any name or version. No content or header disagreed with the catalog — the
three files needed no fix. The table-to-file attribution remains each file's
own disclosed inference (the catalog only shows end state, never which
transaction created which object), not upgraded to fact by this re-check.

## Ledger rows with no file

The mirror image of the section above. Measured 2026-09-05 against the same
`list_migrations` read (871 rows) and the same 364-file tree: **551 ledger
rows have no matching local file.** `240` of those predate
`20260527000000_prod_public_baseline.sql` — an 859 KB consolidation that
squashes the entire pre-baseline production history into one file, so those
240 never need individual reconciliation — leaving **311 post-baseline**.

### Policy

These are the June–August dashboard-applied history: one-off hardening
sweeps, same-day iterative fixes, and small direct-apply changes made through
the Studio/Management API rather than this repo's later file-then-apply
discipline. `scratchpad/exec/details-supabase-for-a3c.md` §2(b) hand-verified
a large sample of the 311 and found the dominant, well-understood shape —
**271 of 314 (86%, at that read) match a file under the exact same name at a
different version stamp** (file authored, applied hours-to-days later under
the ledger's apply-time stamp — never a materially different production
change), a further 28 resolve via fuzzy/same-day name matching, and only 15
have no plausible file match at all (pure one-off sweeps: grant/revoke
hardening, a production data backfill, and the three 2026-09-04
golf-messaging rows since given files elsewhere in this reconciliation). None
of that per-row detail is reproduced here — the point of this section is the
policy, not a second copy of the pairing table.

**The drift ratchet holds this count, and it may only go down.**
`.migration-drift-baseline.json`'s `production_only` field (currently `551`)
is enforced by `scripts/db/migration-ledger-drift.mjs`, which fails CI if the
live count rises above it. It falls only when an `--update` run follows
genuine drift paydown — retroactively authoring a file for one of the 15
no-plausible-match rows, for instance — never by editing the baseline number
directly.

**Do not back-fill these as migration files.** For the 271+28 matched rows, a
file already exists and describes the real change; writing a second file
under the ledger's version stamp would create two files claiming to be the
same migration, and risks a second `CREATE OR REPLACE` diverging from the
first the next time either is edited. For the 15 unmatched rows, writing a
file after the fact would assert a level of certainty about "what exactly
ran" that this reconciliation's read-only tools cannot support — see
`scratchpad/exec/details-supabase-for-a3c.md`'s own "What I could not verify"
section.

**Do not delete these rows from the ledger.**
`supabase_migrations.schema_migrations` is the historical record of what
actually executed against production, however it was invoked. Deleting a row
asserts a migration never happened when the live catalog says otherwise — the
same category of error `.claude/rules/shipping.md` §1 calls "a session that
obeyed the docs produced fluent, confident, broken work," just pointed at the
ledger instead of a doc.

### The 20 newest post-baseline rows with no file

Shown so a reader can see the shape without opening `list_migrations`
directly. All 20 are dated 2026-08-25 or earlier; measured 2026-09-05, **zero**
ledger rows from 2026-08-26 onward lack a matching local file version stamp —
this reconciliation does not know or claim why that shift happened, only that
it did. The first 13 below are also independently documented in the
register's row for 13 production-only versions (search that row above for
the same 13 filenames); the remaining 7 were not previously called out
individually anywhere in this file.

| Ledger version | Ledger name |
|---|---|
| `20260825233238` | `fix_round_recap_wrapper_definer` |
| `20260825125512` | `restore_atomic_lifecycle_capability_v2` |
| `20260825124728` | `allow_protected_atomic_round_submit` |
| `20260825121433` | `restore_golf_round_lifecycle_contract` |
| `20260825121310` | `permit_completed_round_recap_write` |
| `20260825121238` | `fix_active_round_stranding_trigger_record_types` |
| `20260824023141` | `allow_completed_round_reclassify` |
| `20260823235118` | `allow_derived_stats_cache_updates` |
| `20260823233509` | `harden_golf_round_lifecycle_boundaries` |
| `20260823233504` | `preserve_started_round_identity` |
| `20260821165627` | `feature_health_excludes_resolved_incidents` |
| `20260821114110` | `single_flight_round_submit` |
| `20260820172125` | `single_flight_partial_round_save` |
| `20260819173235` | `conversation_creator_cannot_inject_third_party` |
| `20260819033336` | `golf_staff_invite_codes` |
| `20260819031356` | `golf_staff_invite_single_use` |
| `20260818124738` | `fix_putt_break_direction_metric_direction` |
| `20260818010326` | `golf_shots_select_policy_perf` |
| `20260809201741` | `join_request_predicate_staff_strict` |
| `20260809201731` | `golf_rounds_team_write_check` |

## Owner actions, prepared

Prepared by the 2026-09-05 reconciliation (historical; check the row and the
live catalog before running any of it). These statements need credentials with
write access to production and deliberate execution; apply them through
`docs/operations/APPLY_PATH.md` or the Supabase MCP and verify afterwards.
(Section renamed from "Owner SQL, prepared" on 2026-09-05 when O8 added the
first prepared action that is not SQL — a Vercel environment variable.)

### O11 — disable the Supabase GitHub branching integration; it is the only thing keeping this register's HELD files off production

`list_branches` (project `qmnssrrolpinvwjjnufo`, read 2026-09-05) shows the
Supabase-GitHub integration's automatic branching is live: preview branches
exist for PR #1759 (created 2026-09-02) and #1833 (2026-09-04) — the
project's concurrent-branch limit is reached — and the DEFAULT branch record
itself sits in status `MIGRATIONS_FAILED`.

That failing status is not incidental. Every merge to `main` posts a failing
"Supabase Preview" GitHub status reading "Remote migration versions not found
in local migrations directory" — this integration attempting to apply
`supabase/migrations/` straight into production on every merge, and failing
only because of the exact ledger mismatch this file exists to document (the
44 local-no-ledger-row files above, several of them deliberate HOLDs).
**That failure is currently the only thing stopping every HOLD, OBSOLETE, and
UNVERIFIED file in the register above from reaching production
automatically.** If the ledger mismatch is ever fully resolved without also
disabling this integration first, the next merge to `main` would attempt to
apply every one of them — including an unreviewed draft
(`20260708141000`), an explicitly obsolete revoke
(`20260528011000`), and R3-gated privileged migrations nobody has cleared for
an unattended apply (`20260903150000`).

**Action**: Supabase Dashboard → Project → Integrations → GitHub → disable
automatic branching and disable deploy-to-production-on-merge (or uninstall
the GitHub App entirely if branching is not wanted at all), then delete the
two existing preview branches (PR #1759, PR #1833) so the concurrent-branch
limit clears.

**Verification**: `list_branches` returns only the default branch — no
PR-scoped preview branches — and the failing "Supabase Preview" status stops
appearing on new PRs.

This is a dashboard/integration change, not a SQL statement, and
it changes what every future merge to `main` attempts against production —
treat it with the same R3 deliberateness as the SQL actions below.

### O6(a) — insert the two missing ledger rows

**APPLIED 2026-09-06** (owner-authorized). Both rows verified present by `SELECT
version, name` immediately after the INSERT.

Closes the "NO LEDGER ROW" note on `20260903190000` and `20260903193000`
above. `supabase_migrations.schema_migrations` columns (confirmed live via
`list_tables`, schema `supabase_migrations`): `version` (text, PK),
`statements` (text[], nullable), `name` (text, nullable), `created_by` (text,
nullable), `idempotency_key` (text, nullable, unique), `rollback` (text[],
nullable). `statements`/`rollback` are left `NULL` — the exact executed SQL
text was never captured, only the resulting function bodies (verified via
`pg_get_functiondef` md5, per each row's HELD.md entry); this INSERT records
that the version applied, not what its literal statements were.

```sql
INSERT INTO supabase_migrations.schema_migrations (version, name, created_by)
VALUES (
  '20260903190000',
  'helm_debug_stat_snapshot_extensions_search_path',
  'owner action O6(a), 2026-09-05 reconciliation — applied 2026-09-03, ledger row missing'
)
ON CONFLICT (version) DO NOTHING;

INSERT INTO supabase_migrations.schema_migrations (version, name, created_by)
VALUES (
  '20260903193000',
  'helm_debug_error_events_individual_rows',
  'owner action O6(a), 2026-09-05 reconciliation — applied 2026-09-03, ledger row missing'
)
ON CONFLICT (version) DO NOTHING;
```

### O6(b) — a read-only role for the Repair stage

**APPLIED 2026-09-06** (owner-authorized). Role, four grants and four policies
created; `pg_policies` shows the four `helm_repair_ro_*` rows. Minting
`HELM_REPAIR_DB_KEY` still needs the JWT secret and remains an owner step.

`docs/ai-system/selfheal/repair-contract.md` names exactly what Repair reads and
writes: SELECT on `public.background_job_logs` (STEP 0b), `public.admin_events`
and `public.admin_error_resolutions` (STEP 1); INSERT — never UPDATE or DELETE —
on `public.background_job_logs`, and only its own heartbeat row (STEP 6). This
role is what `.github/workflows/selfheal-repair.yml`'s planned
`HELM_REPAIR_DB_KEY` secret (see that workflow's TODO) should actually
authenticate as, in place of the full `SUPABASE_SERVICE_ROLE_KEY` the workflow
uses today — the contract has never needed write access to anything but its own
heartbeat, so the credential should not be able to do more than that.

All three tables have RLS enabled (confirmed live, `list_tables`: 276 of 276
`public` tables carry `rls_enabled = true`), so a bare `GRANT` is necessary
but not sufficient — the role also needs policies, added here rather than
`BYPASSRLS`, which would grant this role more than the contract ever uses.

```sql
CREATE ROLE helm_repair_ro NOLOGIN NOINHERIT;

-- PostgREST's connection role must be able to switch into this one — the
-- same mechanism Supabase's own `anon`/`authenticated` roles use.
GRANT helm_repair_ro TO authenticator;

GRANT USAGE ON SCHEMA public TO helm_repair_ro;

GRANT SELECT ON public.background_job_logs TO helm_repair_ro;
GRANT SELECT ON public.admin_events TO helm_repair_ro;
GRANT SELECT ON public.admin_error_resolutions TO helm_repair_ro;
GRANT INSERT ON public.background_job_logs TO helm_repair_ro;

CREATE POLICY helm_repair_ro_select_background_job_logs
  ON public.background_job_logs FOR SELECT
  TO helm_repair_ro
  USING (true);

CREATE POLICY helm_repair_ro_select_admin_events
  ON public.admin_events FOR SELECT
  TO helm_repair_ro
  USING (true);

CREATE POLICY helm_repair_ro_select_admin_error_resolutions
  ON public.admin_error_resolutions FOR SELECT
  TO helm_repair_ro
  USING (true);

-- Scoped to exactly what STEP 6 writes: its own heartbeat, never another
-- job_type's row and never an update/delete of an existing one.
CREATE POLICY helm_repair_ro_insert_own_heartbeat
  ON public.background_job_logs FOR INSERT
  TO helm_repair_ro
  WITH CHECK (job_type = 'selfheal-repair');
```

Minting a working `HELM_REPAIR_DB_KEY` from this role additionally needs a
JWT signed with the project's JWT secret carrying `{"role": "helm_repair_ro"}`
— that step needs the project's JWT secret, which this reconciliation does
not have access to and does not attempt to derive here.

### O6(c) — stop exposing `graphql_public` over the API

**NOT applied as SQL, by decision 2026-09-06.** Live check: `authenticator` has
no `pgrst.db_schemas` in `rolconfig`, so the exposed-schema list is
dashboard-managed on this project, and Supabase's own troubleshooting docs state
that a manual `ALTER ROLE authenticator SET pgrst.db_schemas` makes the
dashboard stop managing schemas from then on. Do this in Dashboard → Project
Settings → Data API → Exposed schemas: remove `graphql_public`, save. The SQL
below is kept only as the documented alternative.

Independently confirmed 2026-09-05 (`grep -rn "graphql" src/ --include="*.ts"
--include="*.tsx" -i`): exactly 4 lines, all references to the
`graphql_public`/`graphql` schema keys Supabase's own `db:types` generator
always emits into `src/lib/types/database.ts`, plus one test asserting against
that same generated structure. **Zero application code issues a GraphQL query,
imports a GraphQL client, or calls `/graphql/v1` anywhere in `src/`.** The ~430
`pg_graphql_anon_table_exposed`/`pg_graphql_authenticated_table_exposed`
WARN-level security-advisor findings (126 + 308 unique tables) are dead surface
with no code path depending on them.

`supabase/config.toml`'s `[api] schemas = ["public", "graphql_public"]`
governs the **local** stack only. In production the exposed-schemas list is a
project setting (Dashboard → Settings → API → Exposed schemas), which can
also be changed at the database level via the `authenticator` role's
`pgrst.db_schemas` GUC, reloaded live with `NOTIFY pgrst`:

```sql
-- Remove graphql_public from PostgREST's exposed-schema list. Confirm the
-- current value first — this REPLACES the list, it does not remove one entry:
--   SHOW pgrst.db_schemas;   -- or: SELECT rolconfig FROM pg_roles WHERE rolname = 'authenticator';
ALTER ROLE authenticator SET pgrst.db_schemas = 'public';
NOTIFY pgrst, 'reload config';
```

This does not disable the `pg_graphql` extension itself (still installed,
schema `graphql`, version 1.5.11) — only removes it from what PostgREST
serves. If the extension is to be dropped entirely rather than just
unexposed: `DROP EXTENSION IF EXISTS pg_graphql;` (this also drops the
`graphql`/`graphql_public` schemas' generated views/functions; confirm no
Edge Function or Management-API-side tooling depends on the extension being
present before running it — this reconciliation did not check Edge Function
source for that, only `src/`).

### O7 — investigate and, if warranted, restore the `admin_allowlist` vs `users.role` divergence

**(a) RUN 2026-09-06 — one row.** The divergent allowlist entry is the founder
account (the `note` column records it was added 2026-07-29 so `is_super_admin()`
would pass); its `users.role` is `coach`. **(b) deliberately NOT run**:
`users.role = 'admin'` still drives post-login routing
(`src/app/golf/actions/auth.ts`, `src/app/golf/(dashboard)/layout.tsx`) and
team-creation behavior (`src/app/golf/actions/teams.ts`), so flipping the
founder's role changes their day-to-day coach experience — an owner decision.
Owner confirmed 2026-09-06 that `coach` is intentional (that login is the
test-coach account; `admin@` is the admin account, role `admin` and
allowlisted). Resolved by changing the drift check, not the row:
`check-supabase-drift.mjs` now fails only on a `users.role = 'admin'` account
missing from `admin_allowlist` (the 2026-07-29 Forbidden shape) and reports
allowlisted non-admin accounts as deliberate dual-role logins.

Closes the register's "INVESTIGATE, not a migration" row above (F040 in the
2026-09-05 coverage matrix). `db-drift.yml`'s "admin_allowlist and
users.role=admin stay in sync" check
(`scripts/db/check-supabase-drift.mjs`) has failed 5 straight scheduled runs:
one `admin_allowlist` user no longer has `users.role='admin'` in production.

**The specific `user_id` is NOT recorded anywhere this reconciliation (or the
A3 track before it) had access to.** A3's own report says so directly, twice
— once inline ("no `execute_sql` access in this session's read-only Supabase
MCP to identify the specific user") and once in its "what could not be
reconstructed" section ("needs identifying which specific user and why; not
resolvable without `execute_sql` access"). The `db-drift.yml` check itself
(`check-supabase-drift.mjs`'s query below) only returns a COUNT, never the
row — so even the CI log that failed 5 times never printed an id. **There is
no drift-run output anywhere in this repo's evidence trail that names an id
to quote here.** (a) below is the read-only diagnostic that produces one;
(b) is a template the owner fills in from (a)'s result — not a ready-to-run
statement, because no session in this chain has ever seen the actual id.

**(a) — identify every divergent id** (safe, read-only; matches the shape of
`check-supabase-drift.mjs`'s own query, but returns rows instead of a count):

```sql
SELECT a.user_id, a.email, a.note, u.role AS current_role
FROM public.admin_allowlist a
LEFT JOIN public.users u ON u.id = a.user_id
WHERE u.role IS NULL OR u.role <> 'admin';
```

**(b) — restore the role, ONLY if the demotion was accidental** (fill in the
`user_id` from (a) — this reconciliation has no value to put there):

```sql
-- Run (a) first. Decide whether the divergence is a mistake (restore) or
-- intentional (in which case DELETE the stale admin_allowlist row instead —
-- see the register row above). Do not run this against a guessed id.
UPDATE public.users
SET role = 'admin'
WHERE id = '<user_id from O7(a)>';
```

`admin_allowlist` (via `is_super_admin()`) is what actually gates admin
access today — see `docs/operations/SUPABASE_DRIFT_GUARD.md`'s "source of
truth" note — so nothing is broken while this sits uninvestigated. The
divergence is worth closing anyway: a stale `users.role` is exactly the kind
of two-copies-of-one-fact drift `src/lib/admin/require-super-admin.ts`'s own
header describes causing the #736 incident in the other direction.

### O8 — confirm the Inngest signing key in Vercel production actually works

F127 in the 2026-09-05 coverage matrix. Sentry issue `JAVASCRIPT-NEXTJS-QC`
("In cloud mode but no signing key found", culprit `POST /api/inngest`) has
five events, first seen 2026-09-02 and last seen 2026-09-03. Inngest Cloud was
calling back into `/api/inngest` with a signed request and the SDK could not
find a usable `INNGEST_SIGNING_KEY`.

The variable is NOT absent, though. `vercel env ls production`, run
2026-09-05, lists both `INNGEST_EVENT_KEY` and `INNGEST_SIGNING_KEY` in the
Production environment, created about four days earlier (≈2026-09-01). So one
of two things is true, and the owner has to tell which:

1. the deployment that served those requests was built before the variable
   existed — Vercel injects env at build time, so a value added after a
   deploy does nothing until the next promote; or
2. the value itself fails the shape check in `src/lib/inngest/credentials.ts`
   (`classifyCredential('inngest_signing_key', …)` returns `placeholder` or
   `malformed`), which the SDK reports with the same message.

**Action**: after the next production promote, run
`node scripts/inngest-health-check.mjs` against production and look at the
Sentry issue for any event newer than that deploy. No new events → resolve
`JAVASCRIPT-NEXTJS-QC` and this row is closed. New events → the stored value is
wrong; paste the current signing key from app.inngest.com into the Production
variable and promote again.

`scripts/check-required-env.mjs` now refuses a production/preview build that
has `INNGEST_EVENT_KEY` set without `INNGEST_SIGNING_KEY` (added 2026-09-05,
alongside this row). Production already satisfies it, so no deploy is blocked
by it today; it exists so the absent-variable case can never ship again. It
cannot see a wrong value — only the runtime health check can.

## Advisor warnings, classified

`get_advisors(type=security)` returns 589 lints today: 4 ERROR, 476 WARN, 7
INFO. The 4 ERROR-level `security_definer_view` findings have their own
section immediately below ("Dismiss in the Supabase advisor UI") and are not
repeated here. The remaining classes, one paragraph each:

**`pg_graphql_anon_table_exposed` (126 unique tables) and
`pg_graphql_authenticated_table_exposed` (308 unique tables), WARN.** Dead
surface: `grep -rn "graphql" src/ --include="*.ts" --include="*.tsx" -i`
returns exactly 4 lines, all references to the `graphql_public`/`graphql`
schema keys Supabase's own `db:types` generator always emits, plus one test
asserting against that generated structure — zero application code issues a
GraphQL query, imports a GraphQL client, or calls `/graphql/v1` anywhere in
`src/`. These ~430 findings are closed by O6(c) below (unexpose
`graphql_public` from PostgREST via the `authenticator` role's
`pgrst.db_schemas` GUC). **Owner action: run O6(c).**

**`authenticated_security_definer_function_executable` (142 findings, 141
unique names — the gap is legitimate overloading of
`can_view_baseball_player`), WARN.** Per the audit's §1.6 conclusion, this is
not an anon-exposure list — it flags every SECURITY DEFINER function callable
by any signed-in user, which is the correct, intended shape for an RPC helper
layer (`is_*`/`can_*`/`get_my_*` predicate functions dominate the list: 10
golf, 10 baseball, 9 helm_lifting, 112 other). **Revised 2026-09-05 (Phase 2
P3): this paragraph previously said "nothing is prepared to close this class
wholesale, and nothing should be" and stopped there, on the strength of that
same true premise — but "wholesale" and "zero" are different claims, and the
per-function classification that would tell them apart had never been done.
It has now.** Every one of the 141 names was checked against: every
`.rpc(`-shaped call in `src/` (including the `const rpc =
supabase.rpc.bind(supabase)` / `rpcCall(...)` / `fingerprintRpc(...)` /
`(supabase.rpc as any)(...)` detachment idioms this codebase repeats, not
only the literal `.rpc('name'` form); every `CREATE POLICY` USING/WITH CHECK
and `CHECK` constraint body across all 364 migrations (RLS predicate helpers
run IN THE QUERYING SESSION, so `authenticated` needs EXECUTE on them even
though the app never names them — this is the dominant shape, ~70 of the 96
names with no direct `.rpc()` site); every `CREATE TRIGGER`; and every other
function's body, to separate a callee reached only from a SECURITY DEFINER
caller (needs no grant — a DEFINER function executes as its owner, and every
function here is owned by `postgres` per the baseline's "owner-stripped"
comments, so the owner's own implicit privilege on functions it owns survives
any REVOKE against `authenticated`/`anon`/`PUBLIC`) from one actually reached
by app code or RLS. Full working detail: `scratchpad/exec/phase2-P3.md`
(this session) — not committed, reproduce via the same method if it is gone.

The result is nine names, not zero and not 141:
`20260905100000_revoke_secdef_execute_from_authenticated.sql` (register row
below, PENDING OWNER REVIEW) revokes `authenticated`/`anon`/`PUBLIC` EXECUTE
from eight pure trigger functions (`extract_email_click_from_event`,
`sync_coach_last_email_event`, `sync_email_snapshot_from_event`,
`golf_event_documents_assert_same_team`, `golf_holes_recompute_round_totals_fn`,
`set_calendar_feed_token`, `update_round_stats_cache`,
`log_crm_stage_transition` — Postgres never checks the triggering session's
EXECUTE privilege on a trigger function, regardless of SECURITY mode, so this is
a categorical guarantee, not an inference from absent evidence) plus one
internal composability gate, `__admin_rollup_b_gate()` (called only via `PERFORM
public.__admin_rollup_b_gate();` from within its ~17 sibling admin-rollup
SECURITY DEFINER functions, themselves deliberately kept — see those siblings'
own history in `20260602165152_harden_search_path_and_revoke_anon_admin_fns.sql`
and `20260709010100_gate_admin_event_summary.sql` — and owned by the same
`postgres` role as its callers, so the nested call needs no grant).

**Two specific names on this list (`log_crm_stage_transition`,
`unresolve_admin_event`) are exactly what
`20260825235900_revoke_anon_from_secdef_admin_helpers.sql` (see the
classification table above) exists to keep `anon`-clean on a fresh local
build** — that much of the old paragraph, and the classification-table row
it points at, both stand. What does not stand: that migration's silence on
`authenticated` was scope (a LOCAL-drift-to-PRODUCTION fix, deliberately
narrow), not a reviewed finding that `authenticated` is needed — its own WHY
section says so. Re-checked per-function, the two names split:
`log_crm_stage_transition` is one of the eight trigger functions above and is
now revoked. `unresolve_admin_event` is NOT revoked, on different grounds
entirely — see below.

**Five names this migration deliberately leaves alone, each for a distinct,
stated reason, not by default:**

- `recompute_golf_round_totals(uuid)` — the only trigger caller found
  anywhere in the migration corpus is `golf_holes_recompute_round_totals_fn`
  (itself DEFINER-owned, needs no grant for that nested call). But the HELD,
  unapplied, unreviewed draft
  `20260708141000_gate_secdef_ownership_and_redemption.sql` asserts, in its
  own caller-audit, that this function "is invoked BY A TRIGGER on
  golf_shots" and must keep "owner/coach for direct authenticated/anon
  .rpc()". Neither claim is corroborated here — the only trigger on
  `golf_shots` in the whole corpus is `update_golf_shots_updated_at`, calling
  the unrelated `update_updated_at_column()` — but a second, independently
  written, already-committed audit disagreeing with this one is reason
  enough not to resolve the conflict by inference. Left granted.
- `is_in_team(uuid)`, `user_is_golf_team_member(uuid)` — zero callers found
  by the same exhaustive search as the eight trigger functions, but neither
  carries a trigger's categorical exemption; absence of evidence here is
  genuinely just absence of evidence. `is_in_team`'s own `COMMENT ON
  FUNCTION` calls it a "v3 RLS helper... Use for team-scoped shared-read
  policies (Pattern 3 in docs/v3-rls-template.md)" — documented for future
  adoption, not confirmed dead. Left granted.
- `golf_conversation_has_me(uuid)` — flagged by the advisor but has NO
  `CREATE FUNCTION` anywhere in `supabase/migrations/`, not even in the
  2026-05-27 production baseline dump that otherwise contains every
  production function as of that date. It exists in production out of band.
  Unresolved, not dead — left granted, recorded as a knowledge gap rather
  than judged.
- `unresolve_admin_event(uuid[])` — self-gates via `is_super_admin()`
  (`20260729120000_admin_events_unresolve_rpc.sql`), zero confirmed `src/`
  call site today, but that migration's own header states its purpose as
  future Bridge-console wiring ("make Bridge's only mutation reversible"),
  mirroring its already-wired sibling `resolve_admin_event(uuid[])` exactly.
  Revoking now would silently break that wiring the day it ships. Left
  granted — this is the corrected version of the old paragraph's "by design"
  claim for this name; "by design" overstated a scope decision as a reviewed
  one, but the corrected reason (documented future wiring) reaches the same
  answer.

Every remaining name — every `get_admin_*_rollup`, `get_users_with_auth`,
`get_audit_log_recent`, `get_shot_data_quality`, `get_qualifier_leaderboard`,
`get_golf_message_attachments`, `get_baseball_conversations_with_details`,
`get_golf_conversations_with_details`, `admin_resolve_error_fingerprint`, and
every remaining `is_*`/`can_*`/`get_my_*`/`current_*` RLS predicate — is
confirmed either as a direct (if indirectly dispatched) app RPC target, or as
self-gated with an explicit prior security migration that chose to keep
`authenticated` deliberately. Unchanged. **Owner action: review and apply
`20260905100000_revoke_secdef_execute_from_authenticated.sql`** (register row
below); until then this remains 9 open findings out of 142, not 0.

**`extension_in_public` (`citext`, `pg_trgm`), WARN.** Both confirmed
installed with `schema: "public"` via `list_extensions`. The advisor's fix is
to move each extension to a dedicated schema (e.g. `extensions`, where every
other non-`pg_graphql`/`pg_cron` extension in this project already lives).
That is a live-catalog schema move on two extensions with unqualified
references scattered across roughly 276 tables' worth of column types and
`gin_trgm_ops` index definitions — exactly the class of change
`20260903190000`'s own incident in this file (a function's `search_path`
missing the schema `pg_stat_statements` lives in, causing every call to raise
`42P01` until corrected) demonstrates can silently break at the call site
rather than at migration time. No migration is prepared for this. **Owner
decision required before attempting** — audit every dependent object's
schema-qualification or `search_path` first; this is not a same-day fix.

**`rls_enabled_no_policy` (7 tables), INFO.** `backup_ci_junk_rounds_20260821`,
`backup_class_semester_20260813`, `backup_prevyear_classes_20260821`,
`crm_email_templates_backup_20260720`, and `schema_migrations_pruned_20260820`
are dated backup/pruned snapshots — RLS on with zero policies means
unreadable by any non-service role, which is safe for retired data and a
candidate for a future `DROP TABLE`, not a policy fix. **No action** on those
five. `billing_customers` and `billing_invoices` are the two that matter: RLS
on, zero policies, so no `authenticated`/`anon` role can read or write them
today — acceptable if billing is read only through service-role server code,
a silent gap if any client-side billing read exists, because PostgREST
would return zero rows rather than an error and the failure would look like
"no billing data" rather than "no permission." Checked this session:
`grep -rn "billing_customers\|billing_invoices" src/` finds every reference
confined to `src/app/admin/actions/billing.ts` (a `'use server'` action) and
`src/app/api/webhooks/stripe/route.ts` (a server-side route handler) —
both server-scoped, neither reachable from a browser client. **No client-side
read path exists today; no action needed.** Re-run the same grep if a
customer-facing billing UI is ever added, since that is exactly the change
that would turn this from "safe by omission" into a real gap.

## Dismiss in the Supabase advisor UI (F097, 2026-09-05)

Four ERROR-level `security_definer_view` advisor findings are intentional,
not defects, and should be dismissed in the advisor UI (Dashboard → Advisors
→ Security) rather than left open. Each view's creating migration now also
carries a comment block stating the same reasoning at the object itself, so a
future reader hits it there, not only in this file.

| View | Reason to dismiss |
|---|---|
| `public.baseball_coaches_public` | Non-PII coach-identity boundary for messaging + cross-org display (authenticated only, not anon). `security_invoker = false` is required — the view must run with owner rights so it returns non-PII identity for any authenticated caller regardless of that caller's own row-level access to `baseball_coaches`. |
| `public.organizations_public_profile` | Anon-facing security boundary for the public `/baseball/program/[id]` page. Base table `organizations` stays authenticated-only via RLS; anon reads are served exclusively through this view's owner-rights execution. |
| `public.baseball_team_coach_staff_public` | Anon-facing security boundary for the public `/baseball/team/[id]` staff card. Base tables `baseball_team_coach_staff` and `baseball_coaches` stay authenticated-only via RLS. |
| `public.baseball_teams_public_profile` | Anon-facing security boundary for the public `/baseball/team/[id]` and `/baseball/program/[id]` pages. Base table `baseball_teams` stays authenticated-only via RLS. |
| `20261026010000_golf_practice_plans.sql` | **APPLIED — in the production ledger (verified 2026-11-15; hold discharged)** Was: HOLD. | **In the production ledger: `list_migrations` on `qmnssrrolpinvwjjnufo`, read 2026-11-15 after the release-night applies, lists this version. It was not one of that night's 33 `db:apply` runs, and this register did not record when or by which route it was applied; the text below was written before the apply.** N-00 v2 Practice, slice 0. New tables only (plans, versions, lines, opens). Held until the Practice tab code merges behind `golf_practice_plans`. Applied alone it is harmless but orphaned: the tables sit empty, and the type regeneration that follows would add tables no code reads yet. Apply 010000 to 010800 in order, in one window, then regenerate `database.types.ts`. | 2026-10-25, N-00 v2 |
| `20261026010100_golf_team_drills.sql` | **APPLIED — in the production ledger (verified 2026-11-15; hold discharged)** Was: HOLD. | **In the production ledger: `list_migrations` on `qmnssrrolpinvwjjnufo`, read 2026-11-15 after the release-night applies, lists this version. It was not one of that night's 33 `db:apply` runs, and this register did not record when or by which route it was applied; the text below was written before the apply.** N-00 v2, slice 0. Team drill bank (coach-only; no DELETE grant, archive instead). Same reason as 010000. Needs `golf_drills` (seeded, 64 rows in the seed file) for the copy FK. | 2026-10-25, N-00 v2 |
| `20261026010200_golf_practice_groups.sql` | **APPLIED — in the production ledger (verified 2026-11-15; hold discharged)** Was: HOLD. | **In the production ledger: `list_migrations` on `qmnssrrolpinvwjjnufo`, read 2026-11-15 after the release-night applies, lists this version. It was not one of that night's 33 `db:apply` runs, and this register did not record when or by which route it was applied; the text below was written before the apply.** N-00 v2, slice 0. Saved groups plus the definer `golf_practice_players_on_team`. Same reason as 010000. | 2026-10-25, N-00 v2 |
| `20261026010300_golf_practice_templates.sql` | **APPLIED — in the production ledger (verified 2026-11-15; hold discharged)** Was: HOLD. | **In the production ledger: `list_migrations` on `qmnssrrolpinvwjjnufo`, read 2026-11-15 after the release-night applies, lists this version. It was not one of that night's 33 `db:apply` runs, and this register did not record when or by which route it was applied; the text below was written before the apply.** N-00 v2, slice 0. Session, block and week templates with a no-people CHECK. Same reason as 010000. The CHECK uses the jsonpath `.**` accessor; verify it compiles on the production Postgres version on a branch first (it is supported since PostgreSQL 12). | 2026-10-25, N-00 v2 |
| `20261026010400_golf_documents_practice_plan.sql` | **APPLIED 2026-11-15 — hold discharged (db:apply, held_override; ledger row and every VERIFY passed)** Was: HOLD. | **Applied to production (`qmnssrrolpinvwjjnufo`) 2026-11-15 at 01:09:08Z (PITR marker `2026-11-15T01:09:08.065Z`) with `node scripts/db/apply.mjs <file> --apply --held-override 20261026010400_golf_documents_practice_plan.sql --reason "Owner (Nick) approved applying the pre-deploy set in chat 2026-11-14"` (db:apply), run from the canonical checkout on main. Exit 0, the ledger carries the version, VERIFY 5/5.** N-00 v2, slice 0. Touches a live table: adds `golf_documents.practice_plan_id`, drops NOT NULL on `file_url`, adds a source CHECK and recreates the coach insert and update policies. **Do not apply before** every `golf_documents` reader filters `file_url IS NOT NULL` (0.4; N-10 item 1). Applied before that, the first published plan files a row with no file, and the current Documents screens, the event attachment picker and the signed-URL helpers would show a broken file or throw on it. Apply only after the N-00 slice 3 PR and the N-10 shim are both on main. **N-10 reader shim (#2504) ships in merge train 3**: every file reader of `golf_documents` filters `file_url IS NOT NULL` or refuses a row without one (getDocuments files-only unless `{ plans: true }`, which only Team Hub passes; event attachments and attach; the announcement attachment check and detail; Ask's documents list; the admin upload feed; getPreviewUrl/getDocument/getTextFileContent by id), pinned by `src/app/golf/actions/__tests__/documents-plan-rows.test.ts`. Until that train is deployed, a production reader can meet a plan row with no file. | 2026-10-25, N-00 v2 with N-10 |
| `20261026010500_golf_practice_plan_save.sql` | **APPLIED — in the production ledger (verified 2026-11-15; hold discharged)** Was: HOLD. | **In the production ledger: `list_migrations` on `qmnssrrolpinvwjjnufo`, read 2026-11-15 after the release-night applies, lists this version. It was not one of that night's 33 `db:apply` runs, and this register did not record when or by which route it was applied; the text below was written before the apply.** N-00 v2, slice 0. Body check and save (definer). Needs 010000 to 010300. Applied before the code, nothing calls it. | 2026-10-25, N-00 v2 |
| `20261026010600_golf_practice_plan_publish.sql` | **APPLIED 2026-11-15 — hold discharged (db:apply, held_override; ledger row and every VERIFY passed)** Was: HOLD. | **Applied to production (`qmnssrrolpinvwjjnufo`) 2026-11-15 at 01:09:15Z (PITR marker `2026-11-15T01:09:15.633Z`) with `node scripts/db/apply.mjs <file> --apply --held-override 20261026010600_golf_practice_plan_publish.sql --reason "Owner (Nick) approved applying the pre-deploy set in chat 2026-11-14"` (db:apply), run from the canonical checkout on main. Exit 0, the ledger carries the version, VERIFY 2/2.** N-00 v2, slice 0. Publish, take down, rain switch, Seen by, chat card state. Writes `golf_documents` plan rows, so it carries 010400's precondition: never apply before the Documents readers are filtered. | 2026-10-25, N-00 v2 |
| `20261026010700_golf_practice_plans_realtime.sql` | **APPLIED — in the production ledger (verified 2026-11-15; hold discharged)** Was: HOLD. | **In the production ledger: `list_migrations` on `qmnssrrolpinvwjjnufo`, read 2026-11-15 after the release-night applies, lists this version. It was not one of that night's 33 `db:apply` runs, and this register did not record when or by which route it was applied; the text below was written before the apply.** N-00 v2, slice 0. Adds `golf_practice_plans` and `golf_practice_plan_versions` to `supabase_realtime`. Harmless alone (RLS applies to Realtime) but pointless before the tables have readers. | 2026-10-25, N-00 v2 |
| `20261026010800_golf_practice_makeups.sql` | **APPLIED 2026-11-15 — hold discharged (db:apply, held_override; ledger row and every VERIFY passed)** Was: HOLD. | **Applied to production (`qmnssrrolpinvwjjnufo`) 2026-11-15 at 01:09:20Z (PITR marker `2026-11-15T01:09:20.371Z`) with `node scripts/db/apply.mjs <file> --apply --held-override 20261026010800_golf_practice_makeups.sql --reason "Owner (Nick) approved applying the pre-deploy set in chat 2026-11-14"` (db:apply), run from the canonical checkout on main. Exit 0, the ledger carries the version, VERIFY 2/2.** N-00 v2, slice 7 (after the first release). Make-up create, complete and list. Applying with the rest is safe (functions only, flag-gated UI), but it is held with the block so the ledger stays in order. | 2026-10-25, N-00 v2 |
| `20261026090300_golf_documents_plan_folder_check.sql` | **APPLIED 2026-11-15 — hold discharged (db:apply, held_override; ledger row and every VERIFY passed)** Was: HOLD. | **Applied to production (`qmnssrrolpinvwjjnufo`) 2026-11-15 at 01:09:25Z (PITR marker `2026-11-15T01:09:25.364Z`) with `node scripts/db/apply.mjs <file> --apply --held-override 20261026090300_golf_documents_plan_folder_check.sql --reason "Owner (Nick) approved applying the pre-deploy set in chat 2026-11-14"` (db:apply), run from the canonical checkout on main. Exit 0, the ledger carries the version, VERIFY 2/2.** N-10, minimum build. An uploaded file may not sit in "Practice plans"; a plan row may sit in any coach folder. Needs N-00 `20261026010400`. Applied alone it fails on the missing column. | 2026-11-04, wiring pass |
| `20261104090000_golf_practice_plan_coach_why_and_draft_row.sql` | **APPLIED 2026-11-15 — hold discharged (db:apply, held_override; ledger row and every VERIFY passed)** Was: HOLD. | **Applied to production (`qmnssrrolpinvwjjnufo`) 2026-11-15 at 01:09:30Z (PITR marker `2026-11-15T01:09:30.182Z`) with `node scripts/db/apply.mjs <file> --apply --held-override 20261104090000_golf_practice_plan_coach_why_and_draft_row.sql --reason "Owner (Nick) approved applying the pre-deploy set in chat 2026-11-14"` (db:apply), run from the canonical checkout on main. Exit 0, the ledger carries the version, VERIFY 3/3.** Practice plan lane. coach_why and the draft-row filer. Needs N-00 010600; applied before it, it refers to tables that do not exist. | 2026-11-04, wiring pass |
| `20261102090000_golf_practice_plan_formats.sql` | **APPLIED — in the production ledger (verified 2026-11-15; hold discharged)** Was: HOLD. | **In the production ledger: `list_migrations` on `qmnssrrolpinvwjjnufo`, read 2026-11-15 after the release-night applies, lists this version. It was not one of that night's 33 `db:apply` runs, and this register did not record when or by which route it was applied; the text below was written before the apply.** Practice plan lane. Plan format table, PP7. Harmless alone; nothing reads it. | 2026-11-04, wiring pass |
| `20261105090000_golf_player_hub_events_class_rows.sql` | **APPLIED 2026-11-15 — hold discharged (db:apply, held_override; ledger row and every VERIFY passed)** Was: HOLD. | **Applied to production (`qmnssrrolpinvwjjnufo`) 2026-11-15 at 01:09:57Z (PITR marker `2026-11-15T01:09:57.488Z`) with `node scripts/db/apply.mjs <file> --apply --held-override 20261105090000_golf_player_hub_events_class_rows.sql --reason "Owner (Nick) approved applying the pre-deploy set in chat 2026-11-14"` (db:apply), run from the canonical checkout on main. Exit 0, the ledger carries the version, VERIFY 1/1.** Class privacy. Same rule as 20261031142000, for the definer hub RPC that skips it. Also lists team events before classes, so classes can't use up its 20. Apply right after 20261031142000. | 2026-11-05, with the redesign follow-ups. |
| `20261105100000_golf_players_coach_reads_inactive_members.sql` | **APPLIED — in the production ledger (verified 2026-11-15; hold discharged)** Was: HOLD. | **In the production ledger: `list_migrations` on `qmnssrrolpinvwjjnufo`, read 2026-11-15 after the release-night applies, lists this version. It was not one of that night's 33 `db:apply` runs, and this register did not record when or by which route it was applied; the text below was written before the apply.** Roster. Lets a staffed coach read their team's inactive members' profile rows, so Roster lists them and they can be marked active again. Production has 5 such rows. Apply with the redesign migrations. | 2026-11-05, with the go-live fixes. Release review 2026-11-11 (B1, B4): `SET LOCAL lock_timeout = '3s'` added as the first statement (policy on golf_players). Not applied on staging yet (VERIFY 0 there): staging first, then production. Owner 2026-11-11 ("Narrow it", review D4/C6): the read ends once the player is active on another team (production: 1 of the 5); the new team's coaches read them through the active membership. Rehearsed on the local release copy 2026-11-11: pgTAP 5/5 (the narrowing case fails on the old body), VERIFY 1/1. Staging proof (B4): the local rehearsal is done (REHEARSAL_LOCAL.md); whether it replaces the staging apply is pending the owner's confirmation. Corrected 2026-11-14: "Not applied on staging yet" is stale. Staging's ledger carries this version and its function runs the NARROWED body (`user_coaches_inactive_golf_member`, prosrc md5 `17a19a53931a8fdc6fb0affd6c0c3d41`, with the `elsewhere` NOT EXISTS). The policy qual is `user_coaches_inactive_golf_member(id)` in both versions, so only the function body shows which one a database runs: check `prosrc LIKE '%elsewhere%'`, not the qual. Production's ledger carries this version (lead, 2026-11-14; not re-read here). `20261114090000` re-applies the narrowed body wherever the first one ran. |
| `20261107090000_golf_participants_column_grants.sql` | **APPLIED — in the production ledger (verified 2026-11-15; hold discharged)** Was: HOLD — PRIORITY security fix, ships ahead of the Messages redesign. | **In the production ledger: `list_migrations` on `qmnssrrolpinvwjjnufo`, read 2026-11-15 after the release-night applies, lists this version. It was not one of that night's 33 `db:apply` runs, and this register did not record when or by which route it was applied; the text below was written before the apply.** Closes a likely cross-conversation read: `golf_participants_update` is `user_id = auth.uid()` only and `authenticated` could write every column, so a member could re-point their own participant row's `conversation_id` at any conversation and then read its messages, post in it and read its `golf-attachments` objects (many members are minors). Revokes UPDATE from `authenticated`/`anon`, grants UPDATE on `last_read_at, notification_level, muted_until, hidden_at` only (every column the app writes), adds BEFORE UPDATE guard `golf_participants_identity_guard` (refuses a change to id, conversation_id, user_id, joined_at for client sessions; keyed on `current_user`, so definer code, service_role and the owner pass), and revokes ALL from `anon`. **Risk low-medium**: no data change; a writer of any other column of this table, or an upsert into it, would get 42501 (full app sweep found none). **App change: none.** **Order**: first of the four; before `20261031150000` (pins) so its triggers sit on the hardened table. **Rollback**: header of the file (drop trigger and function, `GRANT UPDATE ... TO authenticated`; re-opens the hole). pgTAP: `supabase/tests/rls/golf_participants_column_grants.sql`; run `npm run test:rls` first. **Amended 2026-11-10 (review follow-up):** `SET LOCAL lock_timeout = '3s'` replaces the session-level `SET`, so the timeout ends with the file's transaction; `db:apply`, `supabase db reset` and `psql -1` each run the file as one transaction (a plain `psql -f` does not: there the line only warns). `authenticated` also loses TRUNCATE, MAINTAIN, TRIGGER and REFERENCES on the table (both reviews) and keeps SELECT, INSERT, DELETE and the four column UPDATEs. TRUNCATE ignores RLS and worked on this table for an `authenticated` SQL session (pgTAP showed it emptying the table before the change); none of the four is reachable through PostgREST. Nothing needs them: no foreign key references the table, REFERENCES is only checked when a constraint is created, `authenticated` and `anon` own no table and cannot create one in `public`, and no function, cron job or client path truncates, maintains or puts a trigger on it. Fifth VERIFY line, three more pgTAP assertions (28), the grants mirror and the rollback text carry it. **Locks** (measured, `pg_locks` after each statement): SHARE ROW EXCLUSIVE on `golf_conversation_participants`, once (`CREATE OR REPLACE TRIGGER`); writes wait a few milliseconds, reads do not wait and are not waited for. The earlier `DROP TRIGGER IF EXISTS` took ACCESS EXCLUSIVE whenever the trigger existed, so on every re-apply (on a first apply, with nothing to drop, only a brief ACCESS SHARE; corrected 2026-11-10 from the migration review). **Amended 2026-11-10 (final security review, item 4):** adds BEFORE INSERT guard `golf_participants_insert_guard` for client sessions (keyed on `current_user`): a new participant row lands with `joined_at = now()`, `last_read_at`, `hidden_at` and `muted_until` NULL and `notification_level = 'all'`, whatever the INSERT carried. INSERT is granted table-wide, so a conversation's creator could add a member with those columns already set and that person never saw the chat. The app sends only `joined_at = now` (five sites, the same at main and at `d0f467a73`); definer triggers, the owner and service_role insert a row as written. The precondition refuses to run if `notification_level` no longer defaults to `'all'`. Sixth VERIFY line; pgTAP 32 (2 of the 4 new cases fail before the change). **Rollback order**: none; no later file depends on these grants or guards. Owner applies. | 2026-11-07, Messages v2 package M |
| `20261107090100_golf_conversations_messages_column_grants.sql` | **APPLIED 2026-11-15 — hold discharged (db:apply, held_override; ledger row and every VERIFY passed)** Was: HOLD — PRIORITY security fix, ships ahead of the Messages redesign. | **Applied to production (`qmnssrrolpinvwjjnufo`) 2026-11-15 at 01:10:01Z (PITR marker `2026-11-15T01:10:01.852Z`) with `node scripts/db/apply.mjs <file> --apply --held-override 20261107090100_golf_conversations_messages_column_grants.sql --reason "Owner (Nick) approved applying the pre-deploy set in chat 2026-11-14"` (db:apply), run from the canonical checkout on main. Exit 0, the ledger carries the version, VERIFY 8/8.** `golf_conversations_update_v2` let any member rewrite `created_by` (which `golf_conversation_created_by_me()` trusts for participant INSERT and DELETE: take over a team chat and remove coaches), `team_id` (add another team's minors) and `is_team_chat`; `golf_messages_update_v2` let a sender rewrite `conversation_id`, `created_at`, `kind`, `reply_to_id`. Revokes UPDATE from `authenticated`/`anon`; grants `golf_conversations(updated_at)` and `golf_messages(content, edited_at, is_deleted, payload, has_attachments)`; adds BEFORE UPDATE identity guards `golf_conversations_identity_guard` / `golf_messages_identity_guard` (client sessions only, so Postgres's own ON DELETE SET NULL on `reply_to_id`/`team_id` still works); recreates `golf_conversations_insert_v2` to require `created_by = auth.uid()`; revokes ALL from `anon` on both tables. `has_attachments` is granted because the SECURITY INVOKER trigger `update_message_has_attachments()` and `message-attachments.ts:273` write it as the sender. **Risk medium**: hottest messaging tables, but no data change and every app write was swept (conversations: `updated_at`; messages: content, edited_at, is_deleted, payload, has_attachments). `notify_anyway_pushed_at` is stamped by the service role (unaffected). **App change: none** (`title` and `read` are not granted: nothing writes them on Golf, and `read` is set only by the definer RPC `mark_golf_messages_read`). Checked 2026-11-10 against the build production serves (`d0f467a73`) and main: every client write uses only the granted columns and both conversation inserts set `created_by` to the caller. **Order**: after `20261107090000`. **Rollback**: header of the file (re-opens the holes). **What this file closes is UPDATE** (the column grants and guards), plus `created_by` on a conversation INSERT. **INSERT is otherwise not closed here**: it keeps its table-wide grant, so on a new row a client still sets every column the INSERT policies do not check. `20261110090100` (deferred 2026-11-10 by owner direction: not in this release, kept on the local branch `agent/messages-hardening-later`) closes `created_at`, `kind = 'system'` and `reply_to_id` on a new message; `20261110090050` closes `is_team_channel = true` on a new conversation. Still the caller's choice on INSERT after all seven files: `pinned_at`, `pinned_by`, `edited_at`, `is_deleted`, `read` on a new message; `title`, `is_team_chat`, `created_at`, `updated_at` on a new conversation. pgTAP: `supabase/tests/rls/golf_conversations_messages_column_grants.sql`. **Amended 2026-11-10 (review follow-up):** `SET LOCAL lock_timeout = '3s'` replaces the session-level `SET`, so the timeout ends with the file's transaction; `db:apply`, `supabase db reset` and `psql -1` each run the file as one transaction (a plain `psql -f` does not: there the line only warns). `authenticated` also loses TRUNCATE, MAINTAIN, TRIGGER and REFERENCES on both tables (both reviews) and keeps SELECT, INSERT, DELETE and the column UPDATEs. `TRUNCATE golf_messages CASCADE` is stopped by nothing else on production today (`authenticated` holds TRUNCATE on the four tables that reference `golf_messages`); `TRUNCATE golf_conversations CASCADE` was refused only at `golf_conversation_read_marks`. Nothing needs the four privileges: the foreign keys that reference these tables (twelve on a local stack with every held file applied) all sit on tables owned by `postgres`, REFERENCES is only checked when a constraint is created (a send and an attachment insert still pass their foreign-key checks, pgTAP), and no function, cron job or client path truncates, maintains or puts a trigger on either table. Two more VERIFY lines, five more pgTAP assertions (41), the grants mirror and the rollback text carry it. Not covered: `authenticated` still holds TRUNCATE on `golf_message_attachments`, `_mentions`, `_reactions` and `_responses` (GRANT ALL, like most Golf tables); that is a wider sweep. **Locks** (measured, `pg_locks` after each statement): both taken once at the top, `golf_messages` in SHARE ROW EXCLUSIVE first, then `golf_conversations` in ACCESS EXCLUSIVE (the policy needs it), inside a DO block because `supabase db reset` refuses a top-level `LOCK TABLE`. The earlier text took ACCESS EXCLUSIVE on `golf_conversations` and then on `golf_messages` (`DROP TRIGGER IF EXISTS` takes it whenever the trigger exists, so on every re-apply; on a first apply only a brief ACCESS SHARE); the triggers are now `CREATE OR REPLACE TRIGGER`. Messages first because a send holds `golf_messages` while its foreign-key check reads `golf_conversations`: with conversations held first, a send arriving while the file waits deadlocks with it (reproduced on a scratch database). While the file waits for `golf_conversations`, reads of it and sends queue for at most 3s; apply off-peak and run again on a lock timeout. The header no longer says the other columns are "read-only to clients" (true for UPDATE only; see above), and the trigger VERIFY line now names each trigger's table. Owner applies. **Rollback order (added 2026-11-10):** roll back `20261110090500`'s function, `20261110090300` and `20261110090200` first; while they are live they trust `is_team_channel`, and restoring UPDATE lets any member set it. | 2026-11-07, Messages v2 package M |
| `20261107090200_golf_conversation_list_rpc_privacy.sql` | **APPLIED 2026-11-15 — hold discharged (db:apply, held_override; ledger row and every VERIFY passed)** Was: HOLD — PRIORITY privacy fix, ships ahead of the Messages redesign. | **Applied to production (`qmnssrrolpinvwjjnufo`) 2026-11-15 at 01:10:13Z (PITR marker `2026-11-15T01:10:13.850Z`) with `node scripts/db/apply.mjs <file> --apply --held-override 20261107090200_golf_conversation_list_rpc_privacy.sql --reason "Owner (Nick) approved applying the pre-deploy set in chat 2026-11-14"` (db:apply), run from the canonical checkout on main. Exit 0, the ledger carries the version, VERIFY 3/3.** `get_golf_conversations_with_details` (SECURITY DEFINER) returned `COALESCE(u.email,'Unknown')` as `participant_names` for every participant of every conversation the caller was in, so any teammate (minors included) could read co-participants' e-mail addresses by calling the RPC. Same signature and columns (CREATE OR REPLACE): names now come from `golf_players` (first + last) or `golf_coaches.full_name`, else `Unknown`, no e-mail column read; `unread_count` counts from the caller's own `last_read_at` (not the shared `read` flag; a never-read group counts every message from someone else, as the Fairway hook already does, and a never-read direct conversation keeps the flag so old direct messages do not turn unread); `participant_ids` and `participant_names` come from one ordered list; `search_path` pinned to empty and every name schema-qualified. **Risk low.** **App change: none** (`use-golf-messages.ts:1787-1793` sets `participant_names: []` and never reads it; `use-messages.ts` is the Baseball hook). **Order**: any time; independent. **Rollback**: `supabase/rollbacks/20261107090200_golf_conversation_list_rpc_privacy.rollback.sql` (restores the 20261008160000 body and so the e-mail leak). pgTAP: `supabase/tests/rls/golf_conversation_list_rpc_privacy.sql` (18, passed on the real local stack 2026-11-10; its first real run failed one unread assertion, fixed in the function). **Amended 2026-11-10 (review follow-up):** `SET LOCAL lock_timeout = '3s'` replaces the session-level `SET`, so the timeout ends with the file's transaction; `db:apply`, `supabase db reset` and `psql -1` each run the file as one transaction (a plain `psql -f` does not: there the line only warns). **Scope, stated plainly (security review B1, B2):** this stops the RPC handing out e-mail; it does not make e-mail or phone private. `golf_players.email` / `.phone` are still readable from the table by teammates (teammate branch of `golf_players_select`; closed by the held `20261017005000`), `golf_coaches.email` / `.phone` by every coach and player of the same organisation (`golf_coaches_select`), and the Baseball RPC `get_baseball_conversations_with_details` still returns e-mail as `participant_names`. One unread case keeps the shared `read` flag: a direct conversation its viewer has never read. Owner applies. | 2026-11-07, Messages v2 package M |
| `20261107090300_golf_typing_private_topic.sql` | **APPLIED 2026-11-15 — hold discharged (db:apply, held_override; ledger row and every VERIFY passed)** Was: HOLD — PRIORITY privacy fix; needs the client switch to take effect. | **Applied to production (`qmnssrrolpinvwjjnufo`) 2026-11-15 at 03:00:40Z (PITR marker `2026-11-15T03:00:34.248Z`) with `node scripts/db/apply.mjs --apply --held-override 20261107090300_golf_typing_private_topic.sql --reason "Owner (Nick) approved in the pre-deploy set 2026-11-14; deferred, then staging bytes and the two-client Realtime check passed 2026-11-15"` (db:apply). Exit 0, the ledger carries the version, VERIFY 3/3.** Deferred on release night (2026-11-15) until the PRECONDITION below had run and staging's bytes were checked. Staging evidence before the apply: the catalog matches this file (function md5 `0edd5d1382414dc0a68bb3ceaa7cb7f7`, both policies equal), and the two-client Realtime check passed: members receive, a non-member is refused, and an anonymous spoof is not delivered (log: `/private/tmp/claude-501/-Users-ricknini-Downloads-helmv3/5d8dc2ae-bebb-4699-ab2c-5757c20791d3/scratchpad/typing-check/run/two-client.log`, outside the repo). Typing runs on the public broadcast topic `golf-conversation:<id>` (`use-golf-messages.ts:965`, `:1100-1115`; `use-typing-by-conversation.ts`): anyone with the anon key and a conversation UUID can listen to who is typing and spoof it. Adds `golf_typing_topic_allowed(text)` (definer, `REVOKE ... FROM PUBLIC, anon`) and policies `golf_typing_receive` (SELECT) / `golf_typing_send` (INSERT) on `realtime.messages` for `golf-typing:<uuid>`, gated on `golf_conversation_has_me`. **PRECONDITION** (as `20261031150000`): join `golf-typing:<id>` from a second client without `config.private` and confirm nothing arrives; then join privately as a non-member and confirm it is refused. **Risk low**: additive; the old public topic keeps working, so older Fairway builds are unaffected. **App change**: Fairway hook and Clubhouse `use-typing-by-conversation.ts` subscribe with `channel('golf-typing:<id>', { config: { private: true } })` after `realtime.setAuth()`. Remaining gap: inside a private topic a member can still spoof another member's `userId`; the public topic stays open until the last client stops using it. **Order**: any time; the secure effect starts when the clients switch. **Rollback**: header of the file (drop policies and function). pgTAP: `supabase/tests/rls/golf_typing_private_topic.sql` (does not insert into `realtime.messages`; the two-client check above is still required). Owner applies. | 2026-11-07, Messages v2 package M |
| `20261107090400_golf_player_next_class.sql` | **APPLIED 2026-12-23 to production** (rehearsed on staging in a block that rolled back, every VERIFY query passed; applied in one transaction with its ledger row through the Supabase connector, the same VERIFY queries passed on production; additive only). It was applied under the owner's general go for changes that delete or overwrite nothing, a few minutes before he said that existing holds stay; the hold was not lifted for this file by name. Staging still lacks it until `npm run db:staging -- --apply`. Was: **HOLD** | Messages v2 (not a security fix). Adds `golf_player_next_class(p_team_id, p_player_id, p_from)`, a coach-only SECURITY DEFINER read for the Details card "Next: Monday 9:05 AM, Statistics": the next class block after an instant within 15 days, `{starts_at, ends_at, label, kind, time_zone}` or NULL. Same two checks as `golf_team_class_day` (coach of the team, 42501 otherwise; `golf_player_shares_class_status`, which is also false for a player not active on that team, so sharing off, no schedule and another team's player all answer NULL), instant limited to now-7d..now+14d, reads only through `golf_class_blocks_internal` so every suppression applies; `REVOKE ... FROM PUBLIC, anon`. **Risk low**: one new function, nothing calls it until the Details panel ships. **App change**: package D calls it for coach viewers only. **Order**: after the class awareness migrations (applied on production). **Rollback**: `drop function public.golf_player_next_class(uuid, uuid, timestamptz)`. pgTAP: `supabase/tests/rls/golf_player_next_class.sql` (15 assertions, run on a stand-in with a simplified blocks function, not on the real stack). Reformatted 2026-11-10 for the SQL lint ratchet (80 columns; the function is the same SQL, and the prerequisite check raises the same message through a `%` placeholder). Owner applies. | 2026-11-07, Messages v2 package M |
| `20261107090500_golf_search_messages.sql` | **APPLIED 2026-12-23 to production** (rehearsed on staging in a block that rolled back, every VERIFY query passed; applied in one transaction with its ledger row through the Supabase connector, the same VERIFY queries passed on production; additive only). It was applied under the owner's general go for changes that delete or overwrite nothing, a few minutes before he said that existing holds stay; the hold was not lifted for this file by name. Staging still lacks it until `npm run db:staging -- --apply`. Was: **HOLD — OPTIONAL** | Messages v2 search; the app works without it. Adds `golf_search_messages(p_query, p_conversation_id, p_limit)`, SECURITY INVOKER (RLS on `golf_messages` is the scope; a join to the caller's own participant row carries the hidden-conversation rule), literal `%`/`_`/`\`, 2-character minimum, limit clamped 1..100, deleted messages excluded; fixes the in-conversation search that filters a global top 50 and the `.in()` URL-length risk. No index (nothing measured; add a trigram index separately with CONCURRENTLY if needed). The reaction-kind CHECK floated in DATA.md is deliberately not included (production holds only valid kinds, but a CHECK makes a seventh kind a deploy-order hazard). **Risk low**: one new function. **App change**: package A may switch `searchGolfMessagesImpl` / `MessageHits` to one `rpc('golf_search_messages')`. **Order**: after `20261107090000`/`090100`. **Rollback**: `drop function public.golf_search_messages(text, uuid, integer)`. pgTAP: `supabase/tests/rls/golf_search_messages.sql` (15 assertions, stand-in run). Reformatted 2026-11-10 for the SQL lint ratchet (80 columns; the SQL is identical once comments and whitespace are removed). Owner applies. | 2026-11-07, Messages v2 package M |
| `20261110090000_golf_team_chat_self_join.sql` | **APPLIED 2026-11-15 — hold discharged (db:apply, held_override; ledger row and every VERIFY passed)** Was: HOLD — PRIORITY security fix, ships ahead of the Messages redesign. | **Applied to production (`qmnssrrolpinvwjjnufo`) 2026-11-15 at 01:10:27Z (PITR marker `2026-11-15T01:10:27.669Z`) with `node scripts/db/apply.mjs <file> --apply --held-override 20261110090000_golf_team_chat_self_join.sql --reason "Owner (Nick) approved applying the pre-deploy set in chat 2026-11-14"` (db:apply), run from the canonical checkout on main. Exit 0, the ledger carries the version, VERIFY 2/2.** Closes a cross-group read inside a team (security review 2026-11-10, A2; open on production): branch 1 of `golf_participants_insert_v2` let any active player or coach of a team INSERT their own participant row into ANY team chat of that team, and `golf_conversations_select_v2` shows every team-chat id to the whole team, so a player could join a coach's group for a subset of players, read its history and attachments, and rejoin after being removed (many members are minors; production has 8 team chats this reaches). Recreates the policy from production's text with the self-join half removed: a member adds themself only to a conversation they created; branches 2 and 3 (the creator adds people) and the roles are unchanged, character for character. The team channel is not an exception (no app flow at main or at `d0f467a73` self-inserts; `20261110090200` puts new members in it from the roster). **Risk low-medium**: no data change; every participant insert the app makes is by the conversation's creator (five sites, the same at both versions). **App change: none.** **Order**: independent of the `202611070900xx` files, of `20261110090050` and of app deploys. **Rollback**: header of the file (restores the 20261017003000 policy text, checked equal to production's by md5; re-opens the hole). pgTAP: `supabase/tests/rls/golf_team_chat_self_join.sql` (33; 13 fail before the migration, all pass after, local stack 2026-11-10). **Amended 2026-11-10 (review follow-up):** `SET LOCAL lock_timeout = '3s'` replaces the session-level `SET`, so the timeout ends with the file's transaction; `db:apply`, `supabase db reset` and `psql -1` each run the file as one transaction (a plain `psql -f` does not: there the line only warns). **Split 2026-11-10 (migration review, should-fix 1):** the restrictive policy on `golf_conversations` that this file also created is now `20261110090050_golf_conversations_team_channel_coach_only.sql`. One file took ACCESS EXCLUSIVE on participants and then on conversations, the opposite order to every inbox read, so the two could deadlock. **Locks** (measured): ACCESS EXCLUSIVE on `golf_conversation_participants`, once, and only ACCESS SHARE on `golf_conversations` (the new policy's subqueries). Two VERIFY lines. **Rollback order**: none. Apply off-peak and run again on a lock timeout. Owner applies. | 2026-11-10, Messages security review |
| `20261110090050_golf_conversations_team_channel_coach_only.sql` | **APPLIED 2026-11-15 — hold discharged (db:apply, held_override; ledger row and every VERIFY passed)** Was: HOLD — PRIORITY security fix, ships ahead of the Messages redesign. | **Applied to production (`qmnssrrolpinvwjjnufo`) 2026-11-15 at 01:10:32Z (PITR marker `2026-11-15T01:10:32.608Z`) with `node scripts/db/apply.mjs <file> --apply --held-override 20261110090050_golf_conversations_team_channel_coach_only.sql --reason "Owner (Nick) approved applying the pre-deploy set in chat 2026-11-14"` (db:apply), run from the canonical checkout on main. Exit 0, the ledger carries the version, VERIFY 2/2.** The second statement of `20261110090000` until the migration review of 2026-11-10 split that file by table. `golf_conversations_insert_v2` lets any team player INSERT a conversation flagged `is_team_channel = true`; such a row lists first for everyone its creator adds and cannot be hidden, and from `20261110090200` on the flag decides where new team members are put. Adds RESTRICTIVE INSERT policy `golf_conversations_insert_team_channel_coach`: `is_team_channel = true` needs a `team_id` the caller coaches (restrictive so it holds whichever of this file and `20261107090100` runs second). **Risk low**: no data change; no app code sets the flag at main or at `d0f467a73`, only `scripts/seed-demo-team-ops.ts` (service role). **App change: none.** **Locks** (measured): ACCESS EXCLUSIVE on `golf_conversations`, once, and no other table. **Order**: independent of `20261110090000` and of app deploys; before `20261110090200`, whose precondition refuses to run without it. **Rollback**: header of the file (drop the policy); **rollback order**: `20261110090500`'s function, `20261110090300` and `20261110090200` first. pgTAP: `supabase/tests/rls/golf_team_chat_self_join.sql` (33, shared with `20261110090000`: one fixture, both policies). Two VERIFY lines. Owner applies. | 2026-11-10, migration review of PR #2498 |
| `20261110090200_golf_team_channel_auto_join.sql` | **APPLIED 2026-11-15 — hold discharged (db:apply, held_override; ledger row and every VERIFY passed)** Was: HOLD — new behaviour (owner request 2026-11-10), applied separately from the security fixes; RELEASE ORDER: apply to production only AFTER the new app (main) is deployed. The build live before it resolves "new message to X" to the first conversation two users share, which would be the team channel. | **Applied to production (`qmnssrrolpinvwjjnufo`) 2026-11-15 at 01:50:13Z (PITR marker `2026-11-15T01:50:13.250Z`) with `node scripts/db/apply.mjs <file> --apply --held-override 20261110090200_golf_team_channel_auto_join.sql --reason "Owner (Nick) approved the team-chat set right after the deploy in chat 2026-11-14"` (db:apply), run from the canonical checkout on main. Exit 0, the ledger carries the version, VERIFY 3/3.** RELEASE ORDER met: applied after the 01:44Z production deploy of main `5d1f73de8d` (`dpl_zR7tzunviRbdW5WBTzD2BUMPbqPA`), and after `20261110090700`. A player who joins a team was never put in its team channel: join by code (`teams.ts:430`), coach approval (`teams.ts:1356`) and set-active (`team-management.ts:336`) write the roster only, and no trigger existed. Adds SECURITY DEFINER trigger functions `helm_private.golf_team_channel_join_member()` (AFTER INSERT OR UPDATE OF status ON `golf_team_members`, for a row that becomes `active`) and `helm_private.golf_team_channel_join_staff()` (AFTER INSERT ON `golf_team_coach_staff`): the row's user gets a participant row in every conversation with that `team_id` and `is_team_channel = true`, `ON CONFLICT DO NOTHING`; no channel, nothing happens. `search_path = ''`, EXECUTE revoked from PUBLIC, anon, authenticated. Any error is caught and raised as a WARNING, so the roster write never fails. **Risk low-medium**: no data change on apply, **no backfill** (production 2026-11-10: 1 of 12 teams has a channel; on it 1 active player and 2 staffed coaches are missing; the other 11 teams, 96 active players and 18 staff rows, have no channel to join). A new member reads the channel's whole history. **App change: none.** Not included: backfill, channel creation (only the service-role seed script creates one), removal on leaving the team, a `golf_players.user_id` trigger (every player row is created with its account). **Order**: after `20261110090050` and `20261107090100`; its precondition refuses to run without them, because it trusts `is_team_channel`. Apply `20261110090700` before it as well (not a precondition: that file's name sorts later). **Rollback**: header of the file (drop both triggers and functions; rows already added stay). pgTAP: `supabase/tests/rls/golf_team_channel_auto_join.sql` (29; 11 fail before the migration, all pass after, local stack 2026-11-10). **Amended 2026-11-10 (review follow-up):** `SET LOCAL lock_timeout = '3s'` replaces the session-level `SET`, so the timeout ends with the file's transaction; `db:apply`, `supabase db reset` and `psql -1` each run the file as one transaction (a plain `psql -f` does not: there the line only warns). **Locks** (measured): SHARE ROW EXCLUSIVE on `golf_team_members`, then on `golf_team_coach_staff`, each once (`CREATE OR REPLACE TRIGGER`; the earlier `DROP TRIGGER IF EXISTS` took ACCESS EXCLUSIVE on both whenever the triggers existed, so on every re-apply, and nearly every Golf policy reads `golf_team_members`). Roster and staff writes wait a few milliseconds; reads do not wait and are not waited for. **Followed 2026-11-10 by** `20261110090300` (creates the channel and replaces these two function bodies), `20261110090400` (leaving removes), `20261110090500` (the existing teams) and `20261110090600` (team link on INSERT): the "not included" list above is what those four add. **Amended 2026-11-10 (final reviews):** the precondition also refuses to run when an existing `is_team_channel` row has no team or a creator who is not a staffed coach of its team, when a team has two flagged rows, or when `golf_team_members.status` is not `public.team_member_status` (the trigger functions compare with that type outside their exception block). Shown on the local stack in rolled-back transactions: a well-formed channel applies, each of the three bad states is refused. Production 2026-11-10 (read-only): 1 channel, 0 bad rows, 0 teams with two, type correct. **Rollback order**: `20261110090500`'s function and `20261110090300` first; this file before `20261110090050`, `20261107090100` and `20261110090700`, whose rules it trusts. Owner applies. | 2026-11-10, owner request |
| `20261110090300_golf_team_channel_ensure.sql` | **APPLIED 2026-11-15 — hold discharged (db:apply, held_override; ledger row and every VERIFY passed)** Was: HOLD — new behaviour (owner decision 2026-11-10: every team has a team channel), applied separately from the security fixes; RELEASE ORDER: apply to production only AFTER the new app (main) is deployed. The build live before it resolves "new message to X" to the first conversation two users share, which would be the team channel. | **Applied to production (`qmnssrrolpinvwjjnufo`) 2026-11-15 at 01:50:19Z (PITR marker `2026-11-15T01:50:19.072Z`) with `node scripts/db/apply.mjs <file> --apply --held-override 20261110090300_golf_team_channel_ensure.sql --reason "Owner (Nick) approved the team-chat set right after the deploy in chat 2026-11-14"` (db:apply), run from the canonical checkout on main. Exit 0, the ledger carries the version, VERIFY 5/5.** RELEASE ORDER met: applied after the 01:44Z production deploy of main `5d1f73de8d` (`dpl_zR7tzunviRbdW5WBTzD2BUMPbqPA`). `20261110090200` joins a new member to the team's channel "if the team has one", and only the service-role seed script creates one, so 11 of production's 12 teams have none; nothing stopped two channels for one team either. Adds unique index `golf_conversations_one_team_channel_uq` on `(team_id) WHERE is_team_channel`, and `helm_private.golf_ensure_team_channel(p_team_id uuid) RETURNS uuid` (SECURITY DEFINER, `search_path = ''`, EXECUTE revoked from PUBLIC, anon, authenticated): returns the team's channel, creating it when there is none with `created_by` = the primary coach's user, else the coach staffed first (the column is NOT NULL with a foreign key to `users`, and `golf_conversation_created_by_me()` lets the creator add and remove members, so it goes to a coach and never to a player), title `'<team name> — Team Channel'` (the seed script's form; both apps print a group's title and fall back to "Team Group" / "Group"), `is_team_channel` and `is_team_chat` true, and fills it from the roster (active players and staffed coaches with an account). No coach with an account: no channel, until the first one is staffed. Two callers at once get the same channel (`ON CONFLICT (team_id) WHERE is_team_channel DO NOTHING`; checked with two sessions). Replaces the bodies of `helm_private.golf_team_channel_join_member()` / `_join_staff()` (same names, same triggers) so each ensures the channel first; a failure is still only a WARNING. **Risk low-medium**: no data change on apply (the existing teams are `20261110090500`); production has 0 teams with two channels and 0 channels without a team (read-only, 2026-11-10). **App change: none**; no push, e-mail or in-app notification (no trigger on either table sends one and the app notifies on a message). Left in place: the now-redundant `idx_golf_conversations_team_channel`. Not kept in step: a later rename of the team. Known, unchanged: deleting the creator's account deletes the channel (`created_by` is ON DELETE CASCADE, as for every conversation). **Locks** (measured): SHARE on `golf_conversations`, once, from `CREATE UNIQUE INDEX` (not CONCURRENTLY: that cannot run inside `apply.mjs`'s transaction, and the table has 23 rows on production; squawk-ignore with the reason). Conversation writes wait a few milliseconds; reads do not. **Order**: after `20261110090200` (and so `20261110090050` and `20261107090100`); the precondition refuses to run without them or while a team has two channels. **Rollback**: `supabase/rollbacks/20261110090300_golf_team_channel_ensure.rollback.sql` (the two `20261110090200` bodies back, function and index dropped; channels already created stay). pgTAP: `supabase/tests/rls/golf_team_channel_ensure.sql` (33; before the migration 10 of the first 15 fail and the 16th stops the run, after it all pass, local stack 2026-11-10). Two older pgTAP files change on purpose: `golf_team_chat_self_join.sql` creates its two extra channels on teams that have none, and `golf_team_channel_auto_join.sql` expects a player on a channel-less team to get a channel. Owner applies. **Rollback order (added 2026-11-10):** `20261110090500`'s function first (it calls the ensure function), then this file, then `20261110090200`; only after those the files they trust (`20261110090050`, `20261107090100`, `20261110090700`). | 2026-11-10, owner decision |
| `20261110090400_golf_team_leave_removes_participants.sql` | **APPLIED 2026-11-15 — hold discharged (db:apply, held_override; ledger row and every VERIFY passed)** Was: HOLD — new behaviour (owner decision 2026-11-10: leaving a team removes you), applied separately from the security fixes; RELEASE ORDER: apply to production only AFTER the new app (main) is deployed. The build live before it resolves "new message to X" to the first conversation two users share, which would be the team channel. | **Applied to production (`qmnssrrolpinvwjjnufo`) 2026-11-15 at 01:50:27Z (PITR marker `2026-11-15T01:50:27.161Z`) with `node scripts/db/apply.mjs <file> --apply --held-override 20261110090400_golf_team_leave_removes_participants.sql --reason "Owner (Nick) approved the team-chat set right after the deploy in chat 2026-11-14"` (db:apply), run from the canonical checkout on main. Exit 0, the ledger carries the version, VERIFY 3/3.** RELEASE ORDER met: applied after the 01:44Z production deploy of main `5d1f73de8d` (`dpl_zR7tzunviRbdW5WBTzD2BUMPbqPA`). A participant row is a person's whole access to a conversation and nothing removed it when they left the team, so a former player or coach kept reading and posting in the team channel and in every coach's group they were in (many members are minors; production 2026-11-10: 5 such rows on 3 teams). Adds `helm_private.golf_team_remove_departed(p_team_id uuid, p_user_id uuid) RETURNS integer`: if the team still exists and the user has no live link to it (no `active` roster row, no staff row; the test `golf_user_on_conversation_team()` makes), deletes their participant rows for conversations with that `team_id` and `is_team_channel OR is_team_chat`. One-to-one conversations (neither flag) and other teams are left alone. Triggers: `golf_team_members_leave_team_chats` (AFTER UPDATE OF status, active to anything else), `golf_team_members_delete_leave_team_chats` (AFTER DELETE), `golf_team_coach_staff_leave_team_chats` (AFTER DELETE), running `helm_private.golf_team_chats_leave_member()` / `_leave_staff()`. All SECURITY DEFINER, `search_path = ''`, EXECUTE revoked from PUBLIC, anon, authenticated; any error is caught and raised as a WARNING, so the roster or staff write always succeeds (the person then stays in). A login that is both coach and player keeps access until both roles end, in either order. A coach who created the team channel and leaves the staff hands `created_by` to the primary coach still on it, else the one staffed first. Rejoining puts a player back in the channel (auto-join), not in a coach's group. A deleted team is skipped (its rows cascade; conversations keep their members with `team_id` NULL, as before). **Risk medium**: no data change on apply; afterwards a departing person loses the channel, the team's groups and their history at once. **App change: none** (both apps already handle a member the creator removed: "Former member"). **Not closed here**: a coach who created a group and leaves stays its creator, so the INSERT policy still lets them add their own row back; `20261110090600` closes that. The group itself is not deleted and nobody can manage it afterwards. Not covered: deleting a `golf_players` / `golf_coaches` row outright (the trigger cannot resolve the user; the `20261110090500` sweep can be run again). A two-person conversation stored as a team chat counts as a team chat. On a participant delete `golf_participants_read_marks_on_leave` and (once `20261031150000` is applied) `golf_participants_unpin_on_leave` also run, inside the same guarded block. **Locks** (measured): SHARE ROW EXCLUSIVE on `golf_team_members`, then on `golf_team_coach_staff` (`CREATE OR REPLACE TRIGGER`), as `20261110090200`. **Order**: after `20261110090300`, before `20261110090500`. **Rollback**: header of the file (drop three triggers and three functions; people already removed stay removed). pgTAP: `supabase/tests/rls/golf_team_leave_removes_participants.sql` (34; 15 fail before the migration, all pass after, local stack 2026-11-10). `golf_team_channel_auto_join.sql` changes one assertion on purpose (going inactive used to leave the row). Owner applies. **Rollback order (added 2026-11-10):** none; no other file calls its functions. | 2026-11-10, owner decision |
| `20261110090500_golf_team_channel_backfill.sql` | **APPLIED 2026-11-15 — hold discharged (db:apply, held_override; ledger row and every VERIFY passed)** Was: HOLD — DATA CHANGE on live conversations; the owner approves this file on its own, after the counts; RELEASE ORDER: apply to production only AFTER the new app (main) is deployed. The build live before it resolves "new message to X" to the first conversation two users share, which would be the team channel. | **Applied to production (`qmnssrrolpinvwjjnufo`) 2026-11-15 at 01:50:54Z (PITR marker `2026-11-15T01:50:54.838Z`) with `node scripts/db/apply.mjs <file> --apply --held-override 20261110090500_golf_team_channel_backfill.sql --reason "Owner (Nick) approved the team-chat backfill right after the deploy in chat 2026-11-14; counts 11/118/5 re-run, removals saved to helm_private"` (db:apply), run from the canonical checkout on main. Exit 0, the ledger carries the version, VERIFY 5/5.** RELEASE ORDER met: applied after the 01:44Z production deploy of main `5d1f73de8d` (`dpl_zR7tzunviRbdW5WBTzD2BUMPbqPA`), after `20261110090300` and `20261110090400`. COUNTS before: 11/118/5 (channels to create, rows to add, rows to remove); after: 0/0/0. Production now has 12 team channels with 204 participants. The backfill transaction's timestamp, which its ROLLBACK needs as `<ts>`, is `2026-11-15 01:50:55.558352+00`. Backups: `helm_private.golf_conversation_participants_pre_backfill_20261115` (91 rows, saved before the backfill ran) and `helm_private.golf_team_backfill_removals_20261115` (the 5 removed rows). The one file of the set that changes rows when applied. Creates `helm_private.golf_team_channel_backfill() RETURNS TABLE (channels_created, rows_added, rows_removed)` (SECURITY DEFINER, `search_path = ''`, EXECUTE revoked; kept so the sweep can be run again) and runs it once, printing the three counts and the transaction timestamp (RAISE NOTICE; keep that line, the rollback needs the timestamp). For every team with a staffed coach: `golf_ensure_team_channel()`, then every active player and staffed coach with an account who is not in the channel is added. For every team: `golf_team_remove_departed()` for each person in its channel or team chats. A second run reports 0, 0, 0. **Production, read-only counts 2026-11-10** (run the header's `COUNTS` line again first): **11 channels created** (all 11 teams without one have a staffed coach); **117 participant rows added** (114 into the new channels: 96 active players and 18 coaches; 3 into the one existing channel); **5 participant rows removed** (5 people on 3 teams, in 4 coach's groups that all have messages; 3 of the 5 posted there and their messages stay; none created the group, none is in a channel). **What people see**: one new Messages row per person, titled `<team name> — Team Channel`, preview "No messages yet", no badge, first in Fairway's EARLIER section and first in Clubhouse's Pinned card; nothing says "Unknown". No push, e-mail or in-app notification (the file writes no message). Two caveats: (1) Fairway draws a channel with one or two members as a direct thread, by member count (`conversation-kind.ts:39`), so 2 small production teams see the other person's name or "Conversation member" until the team has three people or the app treats `is_team_channel` as a group (app release; not in this file); (2) the 3 people added to the existing channel see its whole history as unread (an in-app badge). A member the creator removed by hand is put back if still on the team. **Risk medium.** **App change: none.** **Locks**: row locks only. **Order**: after `20261110090300` and `20261110090400`; the precondition refuses to run without both. **Rollback**: header of the file. Can be undone: channels it created that still have no message, and the people it added to an existing channel (both by the printed timestamp). Cannot be undone from the database: a created channel that has a message by then, and the 5 removed rows (save the header's "Save before applying" query output first). pgTAP: `supabase/tests/rls/golf_team_channel_backfill.sql` (17; the file stops at its first call before the migration, all pass after; the migration file itself was also run end to end on that fixture in a rolled-back transaction, with its VERIFY lines and rollback, local stack 2026-11-10). Not `-- DECLARATIVE: exempt`: it creates a function, which is mirrored under `supabase/schemas/**`. Owner applies. **Rollback order (added 2026-11-10):** this file first of the channel files, before `20261110090300` and `20261110090200`. | 2026-11-10, owner decision |
| `20261110090600_golf_participants_insert_team_link.sql` | **APPLIED 2026-11-15 — hold discharged (db:apply, held_override; ledger row and every VERIFY passed)** Was: HOLD — security follow-up to `20261110090400`; NOT one of the two features the owner approved on 2026-11-10. Recommended with it; the owner decides. | **Applied to production (`qmnssrrolpinvwjjnufo`) 2026-11-15 at 01:50:06Z (PITR marker `2026-11-15T01:50:06.175Z`) with `node scripts/db/apply.mjs <file> --apply --held-override 20261110090600_golf_participants_insert_team_link.sql --reason "Owner (Nick) approved the team-chat set right after the deploy in chat 2026-11-14"` (db:apply), run from the canonical checkout on main. Exit 0, the ledger carries the version, VERIFY 4/4.** Applied after the 01:44Z production deploy of main `5d1f73de8d` (`dpl_zR7tzunviRbdW5WBTzD2BUMPbqPA`). `20261110090400` removes a person who leaves a team, but `golf_participants_insert_v2` trusts `created_by` and leaving does not change who created a conversation: branch 1 (your own row, in a conversation you created) and branch 3 (the creator adds a team member to a team chat) never ask whether the caller is still on the team. A coach who created a group for some players and was then taken off the staff could put themself back in it with one insert and read it again, or add a current player to it; the same for a player who created a team chat (many members are minors). Reproduced on the local stack: four such inserts succeed before this file. Production 2026-11-10: 0 team chats or channels whose creator has no live link, so nobody is in that position yet. Adds `public.golf_conversation_team_link_ok(p_conversation_id uuid) RETURNS boolean` (STABLE, SECURITY DEFINER, `search_path = ''`, EXECUTE for authenticated and service_role only): false only when the conversation is a team's channel or team chat and the caller is neither an active player nor a staffed coach of that team; and RESTRICTIVE INSERT policy `golf_participants_insert_team_link` on `golf_conversation_participants` with that check. `golf_participants_insert_v2` is not touched. Definer code, the owner and the service role are not held to it. **Risk low-medium**: no data change; every participant insert the app makes into a team chat is by a creator who is on the team (the five sites in `20261110090000`'s header). **App change: none.** Not closed: a group whose creator left has no manager (a product decision); one-to-one conversations are out of scope. **Locks** (measured): ACCESS EXCLUSIVE on `golf_conversation_participants`, once (a policy change needs it). Apply off-peak and run again on a lock timeout. **Order**: independent; it means most with `20261110090400`. **Rollback**: header of the file (drop the policy and the function; re-opens the hole). pgTAP: `supabase/tests/rls/golf_participants_insert_team_link.sql` (20). **Amended 2026-11-10 (final security review, item 3):** the same rule now covers DELETE. Adds RESTRICTIVE DELETE policy `golf_participants_delete_team_link`: your own row always, somebody else's row in a team conversation only while you are on the team. `golf_participants_delete` let a creator who was still in a team chat remove its members without asking whether that creator was still on the team; `20261110090400` ends that only where its triggers ran. The restrictive form was kept over the review's edit to branches 2 and 3 of `golf_participants_insert_v2`: it also covers branch 1 (a former coach re-adding themself), holds in any apply order, and rolls back with three drops. The app removes another member in one place (`removeGolfGroupMember`), as the group's creator; a creator who has left now deletes 0 rows. Four VERIFY lines; 2 of the 8 new pgTAP cases fail before the change. **Rollback order**: none. Owner applies. | 2026-11-10, found while building 20261110090400 |
| `20261110090700_golf_team_members_coach_write_bounds.sql` | **APPLIED 2026-11-15 — hold discharged (db:apply, held_override; ledger row and every VERIFY passed)** Was: HOLD — PRIORITY security fix (final security review of PR #2498, item 1). Apply BEFORE `20261110090200`, whatever the file names say. | **Applied to production (`qmnssrrolpinvwjjnufo`) 2026-11-15 at 01:10:19Z (PITR marker `2026-11-15T01:10:19.787Z`) with `node scripts/db/apply.mjs <file> --apply --held-override 20261110090700_golf_team_members_coach_write_bounds.sql --reason "Owner (Nick) approved applying the pre-deploy set in chat 2026-11-14"` (db:apply), run from the canonical checkout on main. Exit 0, the ledger carries the version, VERIFY 5/5.** `golf_team_members_insert_coach` and `_update_coach` checked only `is_golf_team_coach(team_id)`, and coach sign-up is self-serve: any staffed coach could INSERT a roster row for ANY player id as `active`, or re-point one of their own rows at another player. The coach then read that player's profile row, could add them to team chats, and with the auto-join the player landed in the coach's team channel (many players are minors). Verified on production from `pg_policies` (read-only, 2026-11-10) and reproduced on the local stack: 20 of the 39 pgTAP assertions fail before this file. Recreates the coach INSERT policy as a staffed coach of the team AND a pending `golf_team_join_requests` row for that (team, player), which is what `acceptJoinRequest` has when it inserts (`teams.ts:1355`, the only INSERT a coach session makes, the same line at `d0f467a73`). Adds BEFORE UPDATE guards for client sessions, keyed on `current_user`: `golf_team_members_identity_guard` freezes `id`, `team_id` and `player_id`; `golf_team_join_requests_identity_guard` freezes the same on a request and refuses setting a decided request back to `pending` (the coach UPDATE policy on requests covers every column, so the consent would otherwise be forgeable). **Risk medium**: no data change; every roster write the app makes passes at both versions (approve, reject, set active or inactive, availability, remove, leave, join by code through the definer RPC, service-role scripts; listed with file and line in the header). Column grants were not used: the table gains columns and a missed grant would fail a roster save. **App change: none.** Not closed: a pending request stays valid until the player cancels it or a coach decides it (production holds 0 pending); the request policies stay organization-scoped, which is also where a coach can read ids of players not on their team. **Locks** (measured): SHARE ROW EXCLUSIVE on `golf_team_join_requests`, then ACCESS EXCLUSIVE on `golf_team_members`, the order a join-request write takes them; nearly every Golf policy reads `golf_team_members`, so apply off-peak and run again on a lock timeout. **Order**: needs nothing from the other files; in production before `20261110090200`. **Rollback**: header of the file (restores the one-clause policy, drops both guards); **rollback order**: the channel files first (`20261110090500`'s function, `090400`, `090300`, `090200`), or accept that a coach can again deliver any player into their channel. pgTAP: `supabase/tests/rls/golf_team_members_coach_write_bounds.sql` (39). Five VERIFY lines. Two older pgTAP fixtures (`golf_team_channel_auto_join.sql`, `golf_team_channel_ensure.sql`) gained the pending requests their coach inserts now need; no assertion changed. Owner applies. | 2026-11-10, final security review of PR #2498 |
| `20261202130000_golf_tournament_results_integrity.sql` | **APPLIED 2026-12-03 to production — hold discharged (owner: "Apply", after main 9c4b29387 was deployed and verified live; `npm run db:apply` with the held override; ledger row recorded and every VERIFY query passed)** | Tournaments audit 2026-12-01 fixes (PR #2720, plan `docs/clubhouse/held/data/tournaments-results-integrity.md`). Apply after every earlier golf_tournament migration (all applied). **Risk MEDIUM:** substitutions default true and backfilled true on non-official events; a `cancelled` round state and result-mark state; a score freeze trigger on `golf_tournament_player_rounds` (P0001 `round_closed` on a final or cancelled round, `official` on official results; cascades pass) and the same freeze on `golf_holes` and `golf_shots` of a GolfHelm round linked to such a tournament round (triggers `golf_holes_tournament_freeze` and `golf_shots_tournament_freeze`: the player's own card stops taking holes and shots once the round is final, and takes them again after Reopen round; the app already refused this in `tournaments-holes.ts`); score notes move to a new coach-only table `golf_tournament_score_notes` (the column is kept NULL by a trigger, existing notes moved); `lineup_published_entries` snapshot read by `golf_tournament_my_lineup` (backfilled for published events); a deferred trigger and backfill give every event its own `is_us` field row; `golf_tournament_create`/`_update` read `golf_team_timezone()`; `set_round_status`, `mark` and `publish` replaced (same security invoker and grants). What goes wrong if applied before the PR ships: score edits on a finished round are refused (the old Live screen still offers them and shows its generic refusal); a lineup saved after publishing stops reaching players until re-published (the old builder can't re-publish a saved draft, so publish happens on the next Publish after an on-screen change). What waits on it: Swap player, Reopen/Cancel round, Mark official, coach-only notes. pgTAP: `supabase/tests/rls/golf_tournament_results_integrity.sql` (25 checks: 17 passed on local before the linked-hole and shot cases were added; the 8 new ones run in CI only). Rollback: `supabase/rollbacks/20261202130000_golf_tournament_results_integrity.rollback.sql` (rehearsed forward, back, forward on local). | 2026-12-02 |

This is a different advisor category from O6(c) above — that one is the ~430
WARN-level `pg_graphql_*_table_exposed` findings, closed by unexposing
`graphql_public`. These four are ERROR-level `security_definer_view` findings
on views this repo deliberately built as security-definer boundaries; the
advisor's usual fix for that finding (`security_invoker = true`, or removing
the view) would break each view's actual purpose, described per-row above.

## Adding a row

Anything here must say what would go wrong if it were applied, not merely that
it is held. "Held" without a reason decays into the same unknown this file
exists to prevent.

## Applied on staging only

On 2026-11-04 the owner asked for the Clubhouse redesign migrations on staging
(PROSP DATA, `ybmwektreyrwjscxlogv`), which Preview reads. All 17 redesign rows
above, `20261026010000` to `20261104090000`, are applied and stamped there with
their VERIFY queries passing. They are still **HOLD** for production, which has
none of them.

On 2026-11-14 (owner: staging first, then production after checks) four more
files were applied and stamped on staging, each through `supabase db query
--linked --project-ref ybmwektreyrwjscxlogv --file` with the body `db:apply`
builds (the file plus its ledger row, one transaction):
`20261112090000_golf_players_coaches_contact_columns.sql`,
`20261017102000_golf_event_attendance_players_own_rows.sql`,
`20261114090000_golf_players_coach_inactive_member_narrowed.sql` and
`20261114090100_round_totals_follow_holes.sql`. Every VERIFY query returned a
row. All four are still pending production; their rows above have the staging
evidence.
