TITLE: Clubhouse · Every tab (both, iPad portrait 744 and 820): the phone breakpoint sits exactly on the iPad Air and 10th-generation iPad width, so those iPads get the phone layout while an 834 iPad gets the desk
LABELS: clubhouse, kind:ui-ux, product:golfhelm, role:coach, role:player, needs-device-check, design-system, severity:p3, source:claude

## Where

- Production route: every route under `/golf/dashboard` (the split is global, in the shell)
- Preview fixtures: `/clubhouse-preview/home` (coach), `/clubhouse-preview/calendar` (coach), `/clubhouse-preview/coachhelm-player` (player)
- Role: both
- Viewport: iPad portrait 744 × 1133 (mini), 820 × 1180 (Air, 10th gen), against 834 × 1194 (Pro 11) and 1024 × 1366 (Pro 13); also the installed web app's orientation
- Theme: not theme-specific

## Screenshots

SCREENSHOTS_PENDING
- coach-ipad820-light: Home at 820 × 1180, outlining the phone bottom bar and single column on a 10.9-inch screen
- coach-ipad834-light: Home at 834 × 1194, the desk shell with sidebar, for comparison
- coach-ipad744-light: Home at 744 × 1133 (iPad mini portrait)
- coach-ipad820-landscape-light: Home at 1180 × 820 (the same iPad turned), desk shell

## Steps to reproduce

1. Run the preview server; open `/clubhouse-preview/home` in Chromium (or Safari's responsive mode) at 820 × 1180 with touch emulation.
2. Change the width to 834 × 1194 and reload.
3. Read `public/manifest.json` and `ios/App/App/Info.plist`.

## Actual

- `CH_PHONE_QUERY` is `(max-width: 820px), …` and `CH_DESK_QUERY` starts at `min-width: 821px` (`lib/phone-query.ts:5-7`); 243 `max-width: 820px` and 149 `min-width: 821px` rules repeat it in the stylesheets.
- 820 CSS px is the portrait width of the iPad Air (4th gen on) and the 10th/11th-generation iPad; 744 is the iPad mini. Both get the phone layout: bottom tab bar, one column, phone sheets, stretched to 10 inches. An 834 iPad Pro 11 gets the desk shell with sidebar. Two iPads of nearly the same size get different products.
- The tablet tier in `shell.css:4283-4290` is written for "An iPad portrait (834)" and "a Pro portrait (1024)" only; 744 and 820 are not mentioned.
- Orientation is locked in two of three places while the CSS builds a sideways layout: the web app manifest sets `"orientation": "portrait-primary"` (`public/manifest.json:8`), and native iPhone is portrait-only (`Info.plist` `UISupportedInterfaceOrientations`), yet `CH_PHONE_QUERY` adds `(max-height: 500px) and (pointer: coarse)` "which is an iPhone turned sideways". Native iPad allows all four orientations.

## Expected

- No breakpoint lands on a real iPad width. Either the phone layout stops below 744 (Material's compact/medium line is 600; its medium band 600-839 should be a capped-width or rail layout, not a stretched phone), or 744-839 gets its own medium treatment.
- Landscape is either supported everywhere the CSS supports it, or locked deliberately and the lock is recorded; the installed web app should not force portrait unless that is essential.

Constitution: Article XXII (Tablets, landscape and the widths in between): "iPad portrait widths are not one number: 744, 820, 834, 1024 and 1032 CSS pixels … A breakpoint placed exactly on one of them sends that iPad to the wrong layout." "Avoid the stretched phone: in the medium band, cap the reading width … and promote the bottom tab bar to a rail or sidebar from about 840." "Landscape: make it good or lock it deliberately. Web content must not force one orientation unless that is essential (WCAG 1.3.4)." Article II, WCAG 1.3.4 Orientation.

## Measurements

From source on `b0a82e2`:
- Phone/desk split: 820 / 821 (`lib/phone-query.ts:5,7`), mirrored in 392 media rules.
- iPad portrait widths that fall on the phone side: 744, 820. On the desk side: 834, 1024, 1032.
- Orientation locks: manifest `portrait-primary`; iPhone native portrait only; iPad native all four.

## Code

- `src/clubhouse/lib/phone-query.ts:1-7`: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/lib/phone-query.ts#L1-L7
- `src/clubhouse/styles/shell.css:4283-4292` (tablet tier): https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/styles/shell.css#L4283-L4292
- `public/manifest.json:8`: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/public/manifest.json#L8
- `ios/App/App/Info.plist` (`UISupportedInterfaceOrientations`): https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/ios/App/App/Info.plist
- The parity check that keeps the CSS and the query level: `scripts/clubhouse/check.mjs` (`npm run clubhouse:check`).

## Cause

The breakpoint was set as "a screen up to 820 wide" (owner, redesign sweep) to catch the largest phones in landscape-less portrait and small tablets, without checking the list of iPad widths. The manifest's orientation predates the sideways-phone layout.

## Proposed fix

Proposal, owner decision:
- Option A (smallest): move the split to 743/744 so every iPad gets the desk shell with the W4c tablet tier, and extend that tier's comment and tuning to 744 and 820.
- Option B: keep 820 for the phone chrome but add a medium band (600-839) that caps reading width and uses a rail instead of the bottom bar.
- Either way: decide landscape. If sideways phone is supported in the browser, drop `portrait-primary` from the manifest (or set `any`); if not, remove the `(max-height: 500px)` branch and record the lock in ORIENTATION.

## Acceptance criteria

- [ ] At 744, 820, 834, 1024 portrait and their landscapes, an iPad gets the same shell family (no phone bottom bar on a 10-inch screen unless the owner chose that).
- [ ] The tablet tier comment lists the widths it was tuned for, including 744 and 820.
- [ ] Manifest orientation and the CSS agree; the choice is recorded.
- [ ] Checked on a real iPad Air or 10th-generation iPad (needs device).

## Verify

- `npm run clubhouse:check` (runs `scripts/clubhouse/check.mjs`, which keeps the query and the CSS level) still passes after the query moves.
- Screenshot `/clubhouse-preview/home`, `/clubhouse-preview/calendar` and `/clubhouse-preview/coachhelm-player` at 744, 820, 834, 1024 and 1180 wide, portrait and landscape.

## Links

- Material 3 window size classes: https://m3.material.io/foundations/layout/breakpoints/overview
- WCAG 2.2 SC 1.3.4 Orientation: https://www.w3.org/WAI/WCAG22/Understanding/orientation
- `docs/design/UI_CONSTITUTION.md` Article XXII.
- Tracking: ISSUE_TRACKING
