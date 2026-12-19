# Ask accuracy: release, rollback and support (2026-12-18)

Hardening notes for the Ask accuracy work (plan section 13, PRs 02 to 10, on
`agent/coachhelm-ask-accuracy` and `agent/coachhelm-ask-influence`). Nothing
here is switched on in production by this work: the merge, the deploy and any
flag change are the owner's. `docs/features/coachhelm/README.md` is the feature
hub.

## What shipped, in one table

| Part | Where | Control | Off means |
| --- | --- | --- | --- |
| The distance report: the Stats page's strokes-to-hole-out table as a read, with each cell's shots | `chat/distance-report.ts`, `readers.ts` | `ask_metric_scope_v1` (kill switch, on) | No figure; the answer points at Stats, "Strokes to hole out", and never estimates it |
| How well each lie comparison holds up, and the experiment brief | `chat/distance-influence.ts`, `chat/practice-experiment.ts` | `ask_influence_v1` (off in production, on in preview and development) | The report alone, exactly as before |
| The matrix (heat, bars, tap-to-ask) | Studio `distance_profile` | `ask_distance_report_v1` (kill switch, on) | The same table, same cells and counts, no heat, bars or tap-to-ask; stamped on each read when made, so an old thread keeps its form |
| The holes behind one cell (`cell: "125-150 rough"`) | `chat/distance-cell.ts` | none: only when asked | Roll back the deploy |
| Prompt rules 9 to 13 | `instructions.ts` | none | Roll back the deploy |
| SDK 1.20 and the per-model ledger | PR 07 (own PR) | none | Roll back the deploy; old ledger rows are unchanged |

Plan flags with nothing behind them yet and so **not registered**:
`ask_sections_v1` (the sections protocol is a model output format: it can only
be built and judged with a live evaluation, which needs the owner's spend
approval), `ask_json_render_trial`, `ask_advisor_trial`,
`ask_hosted_skills_trial`, `ask_player_context_trial` (PR 11, billable
experiments, not started). A flag with no code behind it is a switch that does
nothing; register each when its code lands.

## Release ladder

1. Local synthetic cases: `npx vitest run src/lib/coachhelm
   src/app/api/coachhelm src/clubhouse/__tests__/stats-approach-cells.test.ts`.
2. Staging: the live evaluation (`scripts/coachhelm/ask-eval.mjs`) is **not
   run** and must not be until the owner approves the spend. Run with
   `--require-features`. The staging reference/name question in plan section 12
   is resolved (18 Dec 2026): the script's `STAGING_REF` `ybmwektreyrwjscxlogv`
   is the Supabase project named **PROSP DATA** (created 4 Oct 2026, us-west-2,
   healthy, a different project and region from `Helm-Production`
   `qmnssrrolpinvwjjnufo`). The repo has called it staging under that name since
   October (`docs/operations/2026-10-28-prod-drift-capture.md`,
   `scripts/lib/production-site-guard.mjs`, AGENTS.md); the name is a leftover
   from what the project was first made for. Confirmed from the connector's
   project list only; no data was read. The script still refuses an env file
   that does not name that reference.
3. Preview (reads staging): `ask_influence_v1` is on there already. Read one
   real-shaped team's distance report with two coaches: do the "steady",
   "tentative" and "thin" labels match what each would say?
4. Production: deploy with the stamped command in `docs/setup/DEPLOY.md`;
   confirm `npm run release:status`. `ask_influence_v1` stays off until step 3
   is signed. To turn it on: set `production: true` for it in
   `config/feature-flags.yml`, `npm run flags:generate`, merge, deploy. Watch
   the cost and fallback rates below for a day before widening anything else.
5. Named teams first, not percentages: the customer base is small.

## Roll back

- **Switch one thing off:** set the flag's production value to `false` in
  `config/feature-flags.yml`, regenerate, merge, deploy. `ask_influence_v1` off
  removes the extra section; `ask_metric_scope_v1` off removes the distance
  report's figures. Threads already holding an answer keep it; a later question
  in the thread runs the new state.
- **Roll back the deploy** (`docs/setup/DEPLOY.md`) for anything without a flag.
  No schema changed in this work, so nothing is undone in the database and no
  history is deleted.
- Roll back at once on: a figure shown for the wrong player or window, a figure
  marked verified that does not match the Stats page, a practice saved or
  published without a Confirm, or a broken Ask turn. Pause on a sustained rise
  in fallbacks or cost per turn.
- After a rollback open an old thread, a new thread and one that is streaming.

## What to watch

- `golf_coachhelm_llm_calls` per turn: `cost_usd`, `cache_read_input_tokens` and
  the rate-card note (`citations.rate_card`; `citations.unpriced` appears only
  for a model or iteration the table lacks). Sentry: the
  `v3.chat.stream.unpriced` warning (names only).
- Turns marked `features_dropped` (a rejected request is a fault).
- Cost of the influence section: a full read adds under 8,000 characters (about
  2,000 tokens) to one tool result, tested in `distance-influence.test.ts`; it
  adds no tool and no byte to the stable prompt prefix beyond rules 12 and 13.
- Whether coaches open the evidence and ask for practice after a "steady"
  finding; whether a "tentative" one is ever stated as a pattern (read a sample
  of threads).

## Support notes

- "Ask says it is switched off": `ask_metric_scope_v1` is off. The same table is
  on the Stats page.
- "Ask says tentative / thin": the comparison has under 5 shots in a cell, or
  its range includes zero, or one shot carries it, or the mix of distances or
  the earlier rounds disagree. The line names which. It is not an error.
- "Ask will not recommend practice for this": only a steady finding is a basis;
  ask for more rounds on that lie.
- "The numbers differ from my own count": Ask quotes the Stats page's own cells,
  not every swing; a penalty and the next attempt are counted the way Stats
  counts them. Ask never edits a score.
- A practice from Ask is a draft on a card until the coach presses Save and
  Publish; Publish has its own Undo hold.

## Not verified here, said plainly

- Two-coach review, a live evaluation, and the signed-in parity check against
  real rounds: not run.
- The matrix and its plain table were checked in WebKit at phone width (402
  wide), light and the app's dark theme (`data-fw-theme='dark'`): no horizontal
  overflow, figures and sample counts legible. Shots are in
  `~/helm-audit-runs/2026-12-18-ask-accuracy-qa/` (on the owner's machine). Real
  Safari and a real iPhone were not used.
- Staging, production and the Console are untouched: no flag was flipped,
  nothing deployed, no migration applied.
