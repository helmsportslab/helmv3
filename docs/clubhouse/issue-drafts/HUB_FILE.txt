TITLE: Clubhouse · Team Hub Files tile (both, phone and desk): file icons lose their border along the folded corner
LABELS: clubhouse, kind:ui-ux, product:golfhelm, role:player, role:coach, severity:p3, source:claude

## Where

- Production route: `/golf/dashboard/team-hub` (Home tab, Files tile)
- Preview fixtures: `/clubhouse-preview/hub-player` and `/clubhouse-preview/hub`
- Role: both
- Viewport: phone 402 × 874 (WebKit, iPhone 17 Pro) and desk 1440 × 900 (Chromium)
- Theme: light and dark (the border token differs; check both)

## Screenshots

SCREENSHOTS_PENDING
- player-desk-light: one file row cropped to the icon, outlining the top-right diagonal where the 1 px border stops
- player-desk-dark: the same icon in dark
- player-phone-light: the Files tile on the phone for context

## Steps to reproduce

1. Run the preview server.
2. Open `/clubhouse-preview/hub-player` at 1440 × 900 in Chromium.
3. Zoom into a file icon in the Files tile.

## Actual

The dog-eared file icon has a 1 px border on its left, bottom and right edges, but the diagonal fold at the top right has no edge, so the outline reads as broken.

## Expected

The icon's outline is continuous, including the fold, so it reads as a file.

## Measurements

- Icon box: 36 × 44 px (`hub.css:3942-3943`).
- Border: `inset 0 0 0 1px var(--ch-border-strong)` (`hub.css:3946`).
- Clip: `polygon(0 0, 70% 0, 100% 22%, 100% 100%, 0 100%)` (`hub.css:3947`), so the fold runs from 70 % across the top to 22 % down the right side.

## Code

- `src/clubhouse/styles/hub.css:3939-3951`: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/styles/hub.css#L3939-L3951
- Test that should catch it: a CSS assertion in a hub CSS test, or the UI check's screenshot.

## Cause

The border is an inset box-shadow, and `clip-path` cuts the box including that shadow. Along the diagonal the shadow is clipped away, so no stroke is drawn there.

## Proposed fix

Proposal: draw the icon as an inline SVG with its stroke on the path, or keep the box and draw the fold with a `::before` triangle that carries its own 1 px stroke. Do not rely on a box-shadow under `clip-path`.

## Acceptance criteria

- [ ] The file icon's outline is continuous along the fold at phone and desk, light and dark.
- [ ] The type label (for example "PDF") stays legible inside the icon.
- [ ] No `clip-path` clips a box-shadow border on `.ch-hw-files__ty`.

## Verify

- `npx playwright test -c playwright.clubhouse.config.ts`
- `/clubhouse-preview/hub-player` and `/clubhouse-preview/hub` at both sizes, light and dark, zoomed to the icon.

## Links

- Not a numbered 12-10 audit finding; from the 2026-12-11 design review, cause confirmed in CSS on `b0a82e2`.
- Tracking: ISSUE_TRACKING
