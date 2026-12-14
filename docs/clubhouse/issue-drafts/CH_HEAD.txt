TITLE: Clubhouse · CoachHelm (coach, desk): page title is screen-reader only, so the desk page has no visible head
LABELS: clubhouse, kind:ui-ux, product:golfhelm, role:coach, severity:p2, source:claude

## Where

- Production route: `/golf/dashboard/coachhelm` (Team, Brief and Ask share the head)
- Preview fixture: `/clubhouse-preview/coachhelm-team`
- Role: coach
- Viewport: desk 1440 × 900 (Chromium). The phone shows the large title.
- Theme: not theme-specific

## Screenshots

SCREENSHOTS_PENDING
- coach-desk-light: uncropped first screen of CoachHelm Team, outlining the top bar where only the view switch and scope line show and no title
- coach-desk-light: Stats (`/clubhouse-preview/stats`) at the same size, for comparison with a tab that has a visible 40 px title

## Steps to reproduce

1. Run the preview server.
2. Open `/clubhouse-preview/coachhelm-team` at 1440 × 900 in Chromium.
3. Look for the page title.

## Actual

No visible title. The top bar holds the view switch and a scope line; the `<h1>` exists only for assistive tech.

## Expected

The desk page head shows the large title and one context line, like the other tabs. Law 1 (`design/refresh/DESIGN_LANGUAGE.md:25`) names the page head as "the 40px desk title in the forest title ink (owner 24 Nov 2026), its one meta line and its actions".

## Measurements

- Visible title height on desk: 0 px (`ch-sr-only`). Target: the large-title role, 700 weight, 40 / 46 px on desk (type table, `DESIGN_LANGUAGE.md:169-187`).

## Code

- `src/clubhouse/screens/coachhelm/CoachHelmHead.tsx:8-24`: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/screens/coachhelm/CoachHelmHead.tsx#L8-L24
- Test that should catch it: a new `CoachHelmHead` test (desk renders a visible `LargeTitle`).

## Cause

On a desk, `CoachHelmHead` renders the title as `<h1 className="ch-sr-only">` and puts only the tabs and scope into `DeskTop` (`:15-23`). The doc comment (`:9-11`) records this as following the design and FID-TEAM-3.

## Proposed fix

Proposal: on desk, render `LargeTitle` with the title and `LargeTitleContext` with the scope, as the phone branch does (`:25-30`), and keep the view switch in the head's actions. This reverses the choice recorded in the comment (FID-TEAM-3), so confirm with Nick in the PR; the 12-10 audit's S1 ("page head has no single shape") supports one head shape.

## Acceptance criteria

- [ ] At 1440 × 900 CoachHelm Team, Brief and Ask show a visible large title in the page head.
- [ ] Exactly one `<h1>` remains on the page.
- [ ] The view switch and scope are still visible and work.
- [ ] A unit test asserts the desk head renders a visible title.

## Verify

- `npm run test:file -- src/clubhouse/screens/coachhelm/` (the new head test)
- `npx playwright test -c playwright.clubhouse.config.ts`
- `/clubhouse-preview/coachhelm-team` at 1440 × 900 (Chromium), light and dark.

## Links

- `docs/clubhouse/CLUBHOUSE_AUDIT_2026-12-10.md` polish plan S1 (page head shape); not a numbered finding.
- Related: ISSUE_CH_RECHECK.
- Tracking: ISSUE_TRACKING
