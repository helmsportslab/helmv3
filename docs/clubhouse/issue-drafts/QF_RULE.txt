TITLE: Clubhouse · Qualifiers list (both, phone): section heads "Active", "Upcoming" and "Concluded" draw a 3 px double rule
LABELS: clubhouse, kind:ui-ux, product:golfhelm, role:player, role:coach, surface:mobile, severity:p3, source:claude

## Where

- Production route: `/golf/dashboard/qualifiers`
- Preview fixtures: `/clubhouse-preview/qualifiers-player` (player), `/clubhouse-preview/qualifiers` (coach)
- Role: both
- Viewport: phone 402 × 874 (WebKit, iPhone 17 Pro). The rule is inside the phone media block only; desk is not affected.
- Theme: light and dark (the token has a dark value, `tokens.css:1424`)

## Screenshots

SCREENSHOTS_PENDING
- player-phone-light: the list cropped to two section heads, outlining the double line above each
- player-phone-dark: the same crop in dark
- coach-phone-light: the coach's list, to show both roles share it

## Steps to reproduce

1. Run the preview server.
2. Open `/clubhouse-preview/qualifiers-player` at 402 × 874 in WebKit.
3. Look at the line above each section head.

## Actual

Each section head ("Active", "Upcoming", "Also active", "Concluded") has a 3 px double border on top: two thin lines with a gap.

## Expected

One quiet separation per section, or none where the section already sits in a card. The double rule is a heavy ornament that repeats on every section of a phone list.

## Measurements

- `--ch-ledger-rule-double: 3px double rgb(28 25 18 / 0.36)` light (`qualifiers.css:3674`), `3px double rgb(205 187 142 / 0.22)` dark (`tokens.css:1424`).
- The token appears 52 times across 20 stylesheets on `b0a82e2`; this issue covers the Qualifiers list heads only.

## Code

- `src/clubhouse/styles/qualifiers.css:1795-1797` (inside the phone block that opens at `:1528`): https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/styles/qualifiers.css#L1795-L1797
- Phone media block: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/styles/qualifiers.css#L1528
- The comment that records it as intended, `qualifiers.css:1789-1790`: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/styles/qualifiers.css#L1789-L1790
- Heads in markup: `src/clubhouse/screens/qualifiers/QualifiersList.tsx:208, 215`: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/screens/qualifiers/QualifiersList.tsx#L207-L215
- Test that should catch it: a CSS assertion beside `src/clubhouse/__tests__/qualifiers-premium.test.tsx`.

## Cause

In the phone media block, `.ch-qf--list .ch-qf-sec > h2` sets `border-top: var(--ch-ledger-rule-double)` (`:1797`). The `data-canopy` overrides for these heads (`:2868-2873`, `:3511`, `:3609`) are all inside desk media blocks (`min-width: 821px`), so nothing resets the border on a phone.

Correction to the 2026-12-11 notes: those notes said the canopy override adds a hairline under each head on the phone as well. It does not; that override is desk-only. On the phone the defect is the double border alone.

## Proposed fix

Proposal: set `border-top: 0` on `.ch-qf--list .ch-qf-sec > h2` in the phone block, or replace it with the single `--ch-ledger-rule` hairline. Following the 12-10 audit's S3/S4, the head could move inside its card instead.

Owner check: the comment at `qualifiers.css:1789` calls the double rule part of the design, and the 12-10 audit held finding #11 (Qualifiers section heads) "as designed". Confirm with Nick that removing the double rule is outside that hold before merging.

## Acceptance criteria

- [ ] On the phone, Qualifiers list section heads have no 3 px double border, light and dark, both roles.
- [ ] Desk is unchanged.
- [ ] A CSS test asserts the phone head's `border-top` is not the double token.
- [ ] Nick has confirmed the change does not undo the finding #11 hold.

## Verify

- `npm run test:file -- src/clubhouse/__tests__/qualifiers-premium.test.tsx`
- `npx playwright test -c playwright.clubhouse.config.ts`
- Both fixtures at 402 × 874 (WebKit), light and dark.

## Links

- `docs/clubhouse/CLUBHOUSE_AUDIT_2026-12-10.md` finding #11 (held as designed; its cited line `qualifiers.css:1843-1854` is the detail page's `.ch-qfm-head`, not this rule).
- Tracking: ISSUE_TRACKING
