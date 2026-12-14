TITLE: Clubhouse · Every tab (both, phone and desk, dark): primary button label reads 4.98:1, under the 7:1 direction; owner call
LABELS: clubhouse, kind:ui-ux, product:golfhelm, role:coach, role:player, design-system, needs-partner-decision, severity:p3, source:claude

## Where

- Production routes: every `/golf/dashboard/*` page with a primary button
- Preview fixtures: any screen with a primary key in dark, for example `/clubhouse-preview/calendar` (coach) and `/clubhouse-preview/home-player`
- Role: both
- Viewport: phone 402 × 874 (WebKit) and desk 1440 × 900 (Chromium)
- Theme: dark only

## Screenshots

SCREENSHOTS_PENDING
- coach-phone-dark: a primary button cropped, with the measured ratio in the caption
- player-desk-dark: a primary button on the desk, same caption

## Steps to reproduce

1. Run the preview server.
2. Open a fixture with a primary button in the dark theme.
3. Measure the label colour against the button fill.

## Actual

Label `--ch-text-on-accent` `#f4eedd` on `--ch-primary-bg` `#25734d` = 4.98:1.

## Expected

Law 1 and the readable-first direction aim for 7:1 (`docs/design/UI_CONSTITUTION.md:39` states 7:1 as the phone body stretch target). 4.98:1 passes the 4.5:1 floor.

## Measurements

Computed with the WCAG 2 formula on `b0a82e2` token values:
- `#f4eedd` on `#25734d`: 4.98:1 (today).
- `#f4eedd` on `#185638`: 7.47:1 (the darker fill the 12-10 audit names).
- `#ffffff` on `#25734d`: 5.77:1, so a lighter label alone cannot reach 7:1.
- `#185638` against the dark card `#212722`: 1.76:1, so the key would sink into its card. Today's `#25734d` against the dark card: 2.64:1.

## Code

- `src/clubhouse/styles/tokens.css:1345` (`--ch-text-on-accent`, dark): https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/styles/tokens.css#L1345
- `src/clubhouse/styles/tokens.css:1429-1431` (`--ch-primary-bg` and hover and press, dark): https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/styles/tokens.css#L1429-L1431
- Test: `src/clubhouse/__tests__/contrast-tokens.test.ts`.

Note: the 12-10 audit and `docs/clubhouse/ORIENTATION.md` cite `tokens.css:1344,1428`; on `b0a82e2` those lines are `--ch-selected-pill-ring` and `--ch-ledger-avatar-ring`. The tokens are one line lower, at 1345 and 1429.

## Cause

A trade-off, recorded as a decision: reaching 7:1 by darkening the fill drops the key to 1.76:1 against the dark card (`CLUBHOUSE_AUDIT_2026-12-10.md:269-272`). The audit kept 4.98:1 and left it to Nick.

## Proposed fix

Owner decision first. Options for Nick:
1. Keep 4.98:1 and record it in `DESIGN_LANGUAGE.md` as an accepted exception for the short bold key label. Close this issue.
2. Reach 7:1 another way: a lighter label cannot get there (pure white `#ffffff` on `#25734d` is 5.77:1), so the fill must darken; add a 1 px lighter ring (as `--ch-primary-shadow` already partly does) so the key still separates from the dark card, and measure the ring at 3:1 against the card.

## Acceptance criteria

- [ ] Nick has picked option 1 or 2, recorded here and in a change note.
- [ ] Option 1: the exception is written in `design/refresh/DESIGN_LANGUAGE.md`; `clubhouse:check` passes.
- [ ] Option 2: label on fill is at least 7:1 and the key's edge is at least 3:1 against `--ch-card-bg` dark, both pinned in `contrast-tokens.test.ts`; screenshots in dark at both sizes.

## Verify

- `npm run test:file -- src/clubhouse/__tests__/contrast-tokens.test.ts`
- `npm run clubhouse:check`
- A dark-theme fixture at both sizes.

## Links

- `docs/clubhouse/CLUBHOUSE_AUDIT_2026-12-10.md` finding #28 (P3, kept pending Nick's call) and decision at `:269-272`.
- Design-doc contradiction C4 (4.9:1 target vs 7:1), in ISSUE_DOCS.
- Tracking: ISSUE_TRACKING
