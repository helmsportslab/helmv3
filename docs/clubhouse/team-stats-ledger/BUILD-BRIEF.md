# Build brief

Seven small stacked draft PRs, each behind the flag, which ships off everywhere.

## The flag

`clubhouse_team_stats_ledger` in `config/feature-flags.yml`: type `release`,
owner `clubhouse`, default `false`,
`false` in every environment, created 2026-12-14, expires 2027-03-14. Read with
`isFlagEnabled` server side in
`StatsTeam.tsx` and passed to the desktop and phone bodies.

## Order

| # | PR | Holds |
| --- | --- | --- |
| 1 | Flag and tokens | The flag; `--ch-leg-tee`, `--ch-leg-approach`, `--ch-leg-short`, `--ch-leg-putting` in both themes (SPEC §5) |
| 2 | Data | `src/clubhouse/data/stats-ledger.ts` with the optional fields, `LEDGER_PILLARS`, the tournaments read with its own `eventsError` (DATA-CONTRACT); unit tests |
| 3 | Desktop body | `LedgerDesk` and its parts (SPEC §1, §3) |
| 4 | Phone body | `LedgerPhone` (SPEC §2); a separate layout, not the desktop stretched |
| 5 | States | Every row of SCREENS.md; CH-4220 to CH-4224 in the catalog, one `SectionBoundary` each |
| 6 | Motion | MOTION.md, with the `CH_STATS_LEDGER` exception and its tests |
| 7 | Readiness | The checks below |

## Readiness (PR 7)

- Flag off: the page is byte for byte today's page.
- Flag on: every figure matches today's page where both show it.
- An LPGA team reads "LPGA Tour" everywhere.
- 1440 and 390, light and dark, captured in WebKit beside the prototype.

## Limits

Real data only. Tour, never D1. No migrations, no merge, no deploy, no flag
flips.
