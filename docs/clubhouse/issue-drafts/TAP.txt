TITLE: Clubhouse · Stats and every tab (both, phone): small segmented controls (26 px keys) and small buttons (30 px) under the 44 pt target
LABELS: clubhouse, kind:ui-ux, product:golfhelm, role:coach, role:player, surface:mobile, design-system, needs-device-check, severity:p2, source:claude

## Where

- Production routes: `/golf/dashboard/stats` (team and player, the window switch and the player's Area switch); any page with a `size="sm"` button or icon button outside a sheet, for example `/golf/dashboard/calendar` List ("Show N earlier days")
- Preview fixtures: `/clubhouse-preview/stats`, `/clubhouse-preview/player?state=self`, `/clubhouse-preview/calendar-player?view=list`
- Role: both
- Viewport: phone 402 × 874 (WebKit, iPhone 17 Pro); confirm on a real iPhone
- Theme: not theme-specific

## Screenshots

SCREENSHOTS_PENDING
- player-phone-light: Stats window switch with each key's box outlined and labelled with its measured height
- coach-phone-light: team Stats window switch, same treatment
- player-phone-light: Calendar List "Show N earlier days" button with its 30 px box outlined

## Steps to reproduce

1. Run the preview server.
2. Open `/clubhouse-preview/player?state=self` at 402 × 874 in WebKit.
3. In devtools, measure the height of a window-switch key (`.ch-seg--sm .ch-seg__b`) and of any `.ch-btn--sm` on the page.

## Actual

Window-switch keys are 26 px tall inside a 3 px-inset well (32 px overall). Small buttons are 30 px tall, and small icon buttons are 30 × 30 px. None has an enlarged hit area on a page.

## Expected

Touch targets are at least 44 × 44 pt (`docs/design/UI_CONSTITUTION.md:77`, `docs/clubhouse/MOBILE.md:76`). The UI check does not catch these: axe's `target-size` rule uses the 24 px floor, and `e2e/clubhouse-ui-check/known-axe.json` lists no target-size entries.

## Measurements

From CSS on `b0a82e2`, at the default Text Size (`--ch-type-k` = 1):
- `.ch-seg--sm .ch-seg__b`: 26 px (`controls.css:38-41`). The phone rule at `:43-47` raises only `--md` to 38 px.
- `.ch-btn--sm`: 30 px (`ui.css:45-47`). Raised to 36 px with a 44 px `::after` hit area only inside `.ch-modal` and `.ch-fsheet` (`ui.css:55-67`).
- `.ch-iconbtn.ch-btn--sm`: 30 px wide (`ui.css:255-257`).
- Not measured in a browser or on a device for this issue; measure in the fix.

## Code

- `src/clubhouse/screens/stats/WindowSwitch.tsx:49-50`: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/screens/stats/WindowSwitch.tsx#L49-L50
- `src/clubhouse/screens/stats/StatsPlayer.tsx:835` (Area): https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/screens/stats/StatsPlayer.tsx#L835
- `src/clubhouse/styles/controls.css:38-47`: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/styles/controls.css#L38-L47
- `src/clubhouse/styles/ui.css:45-67`: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/styles/ui.css#L45-L67
- `src/clubhouse/styles/ui.css:255-257`: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/styles/ui.css#L255-L257
- `src/clubhouse/screens/calendar/views.tsx:816` (an sm ghost button on a page): https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/screens/calendar/views.tsx#L816
- Tests: `src/clubhouse/screens/stats/__tests__/WindowSwitch.test.tsx`; a CSS test for the hit areas.

## Cause

The small sizes were made for dense cards. The 44 px hit area exists only for sm buttons inside sheets (and on a few pages: `practice.css:1005`, `coachhelm-plan.css:1861`, `messages.css:1824`; segment hit areas at `coachhelm.css:722` and `settings.css:646`). Page-level sm controls on a phone get none.

## Proposed fix

Proposal:
- In the phone media block of `controls.css`, give `.ch-seg__b` (every size) a `::after` hit area with `inset-block: calc((100% - 44 * var(--ch-type-k)) / 2)`, as `ui.css:61-66` does for sm buttons; or raise `--sm` to 38 px on phones for page-level switches.
- Apply the same `::after` to `.ch-btn--sm` and `.ch-iconbtn.ch-btn--sm` on coarse pointers everywhere, not only in sheets. Watch for overlapping hit areas between neighbours.

## Acceptance criteria

- [ ] On the phone, every `.ch-seg__b`, `.ch-btn--sm` and `.ch-iconbtn.ch-btn--sm` has a hit area at least 44 px tall (and 44 px wide for icon buttons), measured in WebKit at 402 × 874.
- [ ] Neighbouring hit areas do not overlap.
- [ ] A test asserts the hit-area rules (CSS) and the window switch still works (`WindowSwitch.test.tsx`).
- [ ] Checked on a real iPhone: the Stats window switch and a small page button take a thumb tap at their edges.

## Verify

- `npm run test:file -- src/clubhouse/screens/stats/__tests__/WindowSwitch.test.tsx`
- `npx playwright test -c playwright.clubhouse.config.ts`
- `/clubhouse-preview/player?state=self`, `/clubhouse-preview/stats`, `/clubhouse-preview/calendar-player?view=list` at 402 × 874 (WebKit); real iPhone.

## Links

- Design-doc contradiction C9 (the Constitution blocks at 24 px but states 44 as the rule), in ISSUE_DOCS.
- 11-13 audit findings F-0017 (43 pt) and F-0023 (42 pt) were treated as defects at the 44 pt line.
- Related: ISSUE_CAL_LIST.
- Tracking: ISSUE_TRACKING
