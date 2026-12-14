TITLE: Clubhouse · Stats and CoachHelm Team (coach, phone and desk): team strokes gained reads -5.7 on Stats and -5.6 on CoachHelm for the same window
LABELS: clubhouse, kind:bug, product:golfhelm, role:coach, severity:p1, source:claude

## Where

- Production routes: `/golf/dashboard/stats` (team, Last 10) and `/golf/dashboard/coachhelm` (Team)
- Preview fixtures: `/clubhouse-preview/stats` and `/clubhouse-preview/coachhelm-team`. **They do not reproduce it**: both draw hand-written figures, not the shared aggregator. Reproduce on staging data, and add a unit fixture as part of acceptance.
- Role: coach
- Viewport: phone 402 × 874 (WebKit) and desk 1440 × 900 (Chromium); the numbers do not depend on size
- Theme: not theme-specific

## Screenshots

SCREENSHOTS_PENDING
- coach-desk-light: Stats team headline strokes gained, outlined, taken on the staging demo team (no real players)
- coach-desk-light: CoachHelm Team hero figure on the same team and day, outlined
Both shots must come from the staging demo team at the same time; caption each with the window label shown.

## Steps to reproduce

1. On the staging demo team, open `/golf/dashboard/stats` with the default Last 10 window and note the team strokes gained.
2. Open `/golf/dashboard/coachhelm` on the same day and note the team figure.
3. Compare.

## Actual

The 12-10 audit reports: "Strokes gained reads −5.7 on Stats and −5.6 on CoachHelm." Neither page says which rounds it read.

## Expected

The same figure over the same window shows the same value on both pages. `stats-team-sg.ts:55-56` states the intent: "the cut is made here so the board and Stats cannot choose different rounds."

## Measurements

- Difference: 0.1 strokes (audit DB3).
- Both pages format with `formatSigned(…, 1)` (`src/clubhouse/lib/format.ts:24`), so rounding is the same.

## Code

Shared aggregator:
- `src/clubhouse/data/stats-team-sg.ts:39-52` (`teamStrokesGained`): https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/data/stats-team-sg.ts#L39-L52
- `stats-team-sg.ts:58-66` (`teamLastTenRounds`, `teamLastTenStrokesGained`): https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/data/stats-team-sg.ts#L58-L66

Stats path:
- `src/clubhouse/data/stats-team.ts:230-255` (load with the team zone, practice cut, per-player `roundsInFilter`): https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/data/stats-team.ts#L230-L255
- `stats-team.ts:335` (`teamStrokesGained(holeWindow, …)`): https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/data/stats-team.ts#L335
- `src/clubhouse/data/stats-filter.ts:314-321` (`selectRounds`: keeps the loader's order, `slice(0, f.last)`): https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/data/stats-filter.ts#L314-L321
- `src/clubhouse/data/season.ts:177` (loader order: `round_date desc, created_at desc, id asc`): https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/data/season.ts#L177
- `src/clubhouse/data/stats-common.ts:87` (`lastTenFloor(new Date(), tz)`): https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/data/stats-common.ts#L87

CoachHelm path:
- `src/clubhouse/data/coachhelm-team.ts:168` (`lastTenFloor(now)`, default zone): https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/data/coachhelm-team.ts#L168
- `coachhelm-team.ts:230-236`: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/data/coachhelm-team.ts#L230-L236
- `src/clubhouse/data/figure-window.ts:27-32` (`lastTenRounds`: sorts `round_date desc` then `id` asc, ignores `created_at`, keeps 18-hole rounds): https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/data/figure-window.ts#L27-L32

Test to extend: `src/clubhouse/data/__tests__/one-sg-source.test.ts`.

## Cause

Not proven without the staging rows. Two differences in round selection are confirmed in code:
1. Tie order. Stats keeps the loader's order (date desc, then `created_at` desc, then id). CoachHelm re-sorts by date desc, then id asc. When a player has two rounds on the same date at the 10th/11th boundary, the two pages keep different tenth rounds.
2. Load floor. CoachHelm computes `lastTenFloor(now)` in the default zone; Stats passes the team zone. This matters only on the boundary day.
A third candidate to rule out: Stats cuts with `countsForScoring` (`stats-team.ts:238`) where CoachHelm uses `roundsForFigures` (`coachhelm-team.ts:230`).

## Proposed fix

Proposal:
- Make both paths choose rounds with one comparator (date desc, `created_at` desc, id), for example by having `lastTenRounds` keep the loader's order or by sorting `selectRounds` the same way.
- Pass the team zone to `lastTenFloor` in `coachhelm-team.ts:168`.
- Confirm `countsForScoring` and `roundsForFigures` keep the same rounds for this window, or route both through one.
- Label each figure with its window ("Last 10 rounds each").

## Acceptance criteria

- [ ] A unit test feeds the same rounds, including two same-date rounds across the 10th/11th boundary, to the Stats path and the CoachHelm path and asserts equal team strokes gained.
- [ ] The same test covers a load on the season boundary day in a non-default team zone.
- [ ] On the staging demo team, Stats Last 10 and CoachHelm Team show the same value on the same day (screenshots of both in the PR).
- [ ] The cause found is written in the PR and in this issue.

## Verify

- `npm run test:file -- src/clubhouse/data/__tests__/one-sg-source.test.ts src/clubhouse/data/__tests__/figure-window.test.ts`
- Staging demo team, both pages, same day.

## Links

- `docs/clubhouse/CLUBHOUSE_AUDIT_2026-12-10.md` data bug DB3 (the SG mismatch is open; the "Rds 2" window part was closed by the P003 head-and-windows note).
- Earlier attempt at one source: `docs/clubhouse/pages/P004-stats-team/changes/2026-11-07-one-sg-source.md`.
- Tracking: ISSUE_TRACKING
