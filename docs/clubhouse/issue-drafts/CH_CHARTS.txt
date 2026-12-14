TITLE: Clubhouse · CoachHelm Team and Stats (coach, phone and desk): charts drawn on the green feature card
LABELS: clubhouse, kind:ui-ux, product:golfhelm, role:coach, design-system, severity:p2, source:claude

## Where

- Production routes: `/golf/dashboard/coachhelm` (Team, the hero card) and `/golf/dashboard/stats` (team, Scoring average card)
- Preview fixtures: `/clubhouse-preview/coachhelm-team`, `/clubhouse-preview/stats`
- Role: coach
- Viewport: phone 402 × 874 (WebKit, iPhone 17 Pro) and desk 1440 × 900 (Chromium)
- Theme: light and dark

## Screenshots

SCREENSHOTS_PENDING
- coach-desk-light: CoachHelm Team hero, outlining the team hole drawing and figure on the deep green card
- coach-phone-light: Stats team, outlining the Scoring average card's bar chart on green
- coach-phone-dark: the Stats chart in dark

## Steps to reproduce

1. Run the preview server.
2. Open `/clubhouse-preview/stats` at 402 × 874 in WebKit; look at the Scoring average card.
3. Open `/clubhouse-preview/coachhelm-team` at 1440 × 900 in Chromium; look at the hero.

## Actual

The team's round-day bars ("Each bar is a round day, against par") are drawn inside the green `SummaryCard feature`. The CoachHelm hero draws the team hole and its figure on the green `.feat` card.

## Expected

`design/refresh/DESIGN_LANGUAGE.md:292` (§9, Charts): "Charts sit on the ivory card, never on a green slab." The chart tokens (`--ch-chart-*`) are specified and contrast-checked against `--ch-card-bg`, not the feature green.

## Measurements

None measured on `b0a82e2`. The chart token contrasts in `DESIGN_LANGUAGE.md:97-112` are all stated "on card-bg"; none is stated on `--ch-feature-bg`. Measure marks and labels on the green with `tools/tod-contrast.mjs` as part of the fix.

## Code

- `src/clubhouse/screens/stats/StatsTeamPhoneShs.tsx:332-347` (the feature card holding the chart): https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/screens/stats/StatsTeamPhoneShs.tsx#L332-L347
- `src/clubhouse/screens/stats/ScoringFeatureChart.tsx:343-416` (`TeamFeatureChart`): https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/screens/stats/ScoringFeatureChart.tsx#L343-L416
- `src/clubhouse/screens/coachhelm/team/TeamBoard.tsx:132-162` (the hero, `feat hero`): https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/screens/coachhelm/team/TeamBoard.tsx#L132-L162
- `src/clubhouse/styles/coachhelm-team.css:187-189` (`.ch-htb .feat` green): https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/styles/coachhelm-team.css#L187-L189
- Tests: `src/clubhouse/screens/stats/__tests__/scoring-feature-chart.test.tsx`.

## Cause

Both cards were built as the view's one feature card and then given the view's lead chart, against §9.

## Proposed fix

Proposal: keep the feature card for the headline figure and its delta, and move the chart onto an ivory card (or an ivory inset inside the feature card). Whether a chart may sit on green is a design-doc question; if Nick prefers the chart on green, change §9 instead and add measured on-green contrast for each chart token. Either way the doc and the code must agree.

## Acceptance criteria

- [ ] On `/clubhouse-preview/stats` and `/clubhouse-preview/coachhelm-team`, no chart is drawn on `--ch-feature-bg`, phone and desk, light and dark; or §9 is changed with Nick's sign-off and on-green contrast is measured and recorded.
- [ ] Chart marks meet 3:1 and labels meet the text target on the surface they sit on (measured, tool named in the PR).
- [ ] `scoring-feature-chart.test.tsx` still passes.

## Verify

- `npm run test:file -- src/clubhouse/screens/stats/__tests__/scoring-feature-chart.test.tsx`
- `npx playwright test -c playwright.clubhouse.config.ts`
- Both fixtures at both sizes, light and dark.

## Links

- `docs/clubhouse/CLUBHOUSE_AUDIT_2026-12-10.md` finding #25 (open; it cites `ScoringFeatureChart.tsx:413` and `TeamBoard.tsx:133`, both inside the ranges above).
- Related: ISSUE_CH_OPTIONF.
- Tracking: ISSUE_TRACKING
