TITLE: Clubhouse · CoachHelm Team (coach, desk): green card title bars contradict law 5; owner to settle the doc or the code
LABELS: clubhouse, kind:ui-ux, product:golfhelm, role:coach, design-system, needs-partner-decision, severity:p2, source:claude

## Where

- Production route: `/golf/dashboard/coachhelm` (Team view)
- Preview fixture: `/clubhouse-preview/coachhelm-team`
- Role: coach
- Viewport: desk 1440 × 900 (Chromium); the phone has the same card heads
- Theme: light and dark

## Screenshots

SCREENSHOTS_PENDING
- coach-desk-light: uncropped first screen, outlining the green hero and each green card title bar in view
- coach-desk-dark: the same in dark

## Steps to reproduce

1. Run the preview server.
2. Open `/clubhouse-preview/coachhelm-team` at 1440 × 900 in Chromium.
3. Count the deep green surfaces in the first screen.

## Actual

The hero card is deep green, and every card head on the board is also a deep green band with feature ink. On the desk grid (`TeamBoard.tsx:415-429`) that is the hero plus the heads of the spot, today, working, huddle, roster and record cards.

## Expected

Either the code follows law 5, or law 5 says what the owner decided. Today they disagree:
- `design/refresh/DESIGN_LANGUAGE.md:29`, law 5: "One feature card per view. Deep green, flat, used once … Everything else is ivory paper." Also §4 `:205` ("Once per view") and §9 `:289`.
- The owner approved Option F (green title bars) on 21 Nov 2026 and kept it on 10 Dec (`docs/clubhouse/CLUBHOUSE_AUDIT_2026-12-10.md:273-275`). The comment at `coachhelm-team.css:2423-2426` records it.

## Measurements

- Green surfaces on the desk grid: 1 hero plus up to 6 card-head bands, depending on which cards render. Count them in the screenshot; not counted on `b0a82e2`.

## Code

- `src/clubhouse/styles/coachhelm-team.css:2423-2440`: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/styles/coachhelm-team.css#L2423-L2440
- `src/clubhouse/styles/coachhelm-team.css:187-189` (the hero): https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/styles/coachhelm-team.css#L187-L189
- `src/clubhouse/screens/coachhelm/team/TeamBoard.tsx:415-429` (the desk grid): https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/screens/coachhelm/team/TeamBoard.tsx#L415-L429
- Doc: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/design/refresh/DESIGN_LANGUAGE.md#L29

## Cause

An owner decision (Option F, 21 Nov 2026) changed the code; the design language was never updated, so the doc and the code disagree.

## Proposed fix

This crosses an owner decision. Two options for Nick:
1. Keep Option F: amend law 5, §4 and §9 to say card title bars may be deep green and the hero stays the one green card. Docs only.
2. Go back to law 5: card heads become ink on the ivory card, with at most a thin green accent; the hero stays the one green card. CSS change in `coachhelm-team.css:2431-2440`.

No code or doc change until Nick picks one.

## Acceptance criteria

- [ ] Nick has picked option 1 or 2, recorded in the issue and in a change note under `docs/clubhouse/pages/P013-*/changes/`.
- [ ] Option 1: `DESIGN_LANGUAGE.md` law 5, §4 and §9 describe the green title bars; `clubhouse:check` passes.
- [ ] Option 2: no card head on CoachHelm Team uses `--ch-feature-bg`; the hero does; screenshots at phone and desk, light and dark, in the PR.

## Verify

- `npm run clubhouse:check`
- `npx playwright test -c playwright.clubhouse.config.ts`
- `/clubhouse-preview/coachhelm-team` at 1440 × 900 (Chromium) and 402 × 874 (WebKit).

## Links

- `docs/clubhouse/CLUBHOUSE_AUDIT_2026-12-10.md:273-275` (decision kept, doc drift flagged).
- Design-doc contradiction C1 in ISSUE_DOCS.
- Related: ISSUE_CH_CHARTS.
- Tracking: ISSUE_TRACKING
