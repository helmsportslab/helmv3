# Team stats: Strokes ledger, hand-off package

**Status: proposal, not built. Docs only.** Nothing under `src/`, `config/` or
`supabase/` changes in this package.
Owner pick 2026-12-13: option 6, the Strokes ledger, "make it premium with
detail and motion and little widgets".

- Page it changes: P004 Stats (team), `/golf/dashboard/stats` for a coach with
  no `?player=`.
- Prototype: <https://claude.ai/artifact/9Zfm7yRK7iJXdKZysYgzWz> (private to the
  owner; option 6, "Ledger, final", is
  the ledger; the other options are the ones the owner did not pick). The
  prototype page and its renders are not in
  this folder yet: the package reached this repo as text. The build captures its
  own renders at 1440 and 390, light
  and dark.
- Every figure in the prototype is **sample data** shaped like `ChTeamStats`.
  The build uses real reads only.

## Read in this order

| # | File | What it holds |
| --- | ------ | --------------- |
| 1 | `SPEC.md` | Layout for desktop and phone, every component with its sizes, copy, tokens, proposed pillar tokens and the contrast table |
| 2 | `DATA-CONTRACT.md` | Every widget mapped to a field `loadTeamStats` already returns, or to a new derived field or read. No migrations |
| 3 | `PLACEMENT.md` | What it replaces in `StatsTeam.tsx` and `StatsTeamPhoneShs.tsx`, what it keeps, and where the drills go |
| 4 | `SCREENS.md` | Every state and screen to build and capture, with CH- codes |
| 5 | `MOTION.md` | Every timing, Reduce Motion and Animations off, and the motion-rule exception it needs |
| 6 | `BUILD-BRIEF.md` | Small-PR build order, the flag, tests, readiness checklist |
| 7 | `OPEN-DECISIONS.md` | What the owner still has to settle, each with a recommendation |
| 8 | The prototype (link above) | The visual source of truth |

## Non-negotiables

1. Strokes gained is always against the Tour (PGA Tour, or LPGA Tour for a
   women's team). Never D1, never "college".
2. Real data only. No figure is invented; a widget with no data shows its empty
   line, never a made-up value.
3. Shot tracking collects what it collects today. Nothing here asks for a new
   input.
4. Desktop is laid out for desktop. The phone is laid out for the phone. Neither
   is the other stretched.
5. Ivory page, cards on `--ch-bg-surface`, text on surfaces, 44pt targets, 16px
   phone page edges, no left-border accent cards, no gloss.
6. Ships behind `clubhouse_team_stats_ledger`. The owner turned it on everywhere
   on 14 Dec 2026; the flag stays until the ledger is baked in (cleanup plan in
   `config/feature-flags.yml`).

## Checked

| What | How | Result |
| --- | --- | --- |
| Layout at 1440 and 390, light and dark | WebKit renders of the prototype (not in this folder) | Clean after fixes listed in SPEC §9 |
| Motion | Frozen frames at 0, 300, 700 and 1300 ms | Order and timing as MOTION.md |
| Contrast | WCAG 2.2 ratios on the card surface, light and dark (SPEC §6) | All text ≥ 7:1 except marks, which are non-text and ≥ 3:1 |
| Data exists | Read `src/clubhouse/data/stats-team.ts`, `stats-team-sg.ts`, `ChRoundCache`, `tournaments.ts` | Mapped in DATA-CONTRACT.md |

## Not checked

| What | Why |
| --- | --- |
| Real iPhone and real Safari | No device from this session |
| Real team data | Prototype uses sample figures |
| Repo tests | Docs only; nothing to run until the build |
| Blur, hover and focus rings in Safari | Needs a Mac |
