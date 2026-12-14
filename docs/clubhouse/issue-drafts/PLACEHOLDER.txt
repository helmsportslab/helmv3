TITLE: Clubhouse · Log a round and Tournaments live entry (both, phone and desk): placeholders "72.8", "134" and "72" read as entered data
LABELS: clubhouse, kind:ui-ux, product:golfhelm, role:coach, role:player, severity:p3, source:claude

## Where

- Production routes: `/golf/dashboard/rounds/new` (Add course sheet: Course rating and Slope) and `/golf/dashboard/tournaments/[id]/live` (Round total)
- Preview fixtures: `/clubhouse-preview/setup` (then open Add course), `/clubhouse-preview/tournament-live`
- Role: the Add course sheet is in Log a round (the `setup` fixture is listed as the player's in `e2e/clubhouse-ui-check/screens.ts:40`); live round entry is the coach's. Labelled both.
- Viewport: phone 402 × 874 (WebKit) and desk 1440 × 900 (Chromium)
- Theme: not theme-specific

## Screenshots

SCREENSHOTS_PENDING
- player-phone-light: the Add course sheet with empty Course rating and Slope fields showing "72.8" and "134", outlined
- coach-phone-light: the live round score sheet with an empty Round total showing "72", outlined

## Steps to reproduce

1. Run the preview server.
2. Open `/clubhouse-preview/setup` at 402 × 874 in WebKit and open the Add course sheet.
3. Look at the empty Course rating and Slope fields.
4. Open `/clubhouse-preview/tournament-live` and open a player's score sheet; look at the empty Round total.

## Actual

Empty fields show "72.8", "134" and "72" in placeholder grey, which can be read as values already entered.

## Expected

Example placeholders say they are examples, as Settings already does after #2827 ("e.g. 4.8", "e.g. NC" at `Golf.tsx:48, 52`).

## Measurements

- Placeholders without "e.g.": 3.

## Code

- `src/clubhouse/screens/rounds/setup/AddCourseSheet.tsx:223` and `:227`: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/screens/rounds/setup/AddCourseSheet.tsx#L221-L228
- `src/clubhouse/screens/tournaments/LiveRound.tsx:675`: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/screens/tournaments/LiveRound.tsx#L675
- Reference pattern: `src/clubhouse/screens/settings/Golf.tsx:48, 52`: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/screens/settings/Golf.tsx#L48-L52
- Tests: `src/clubhouse/screens/rounds/setup/__tests__/setup-keyboards.test.tsx`, `src/clubhouse/screens/tournaments/__tests__/live-phone.test.tsx`.

## Cause

The placeholders were written as bare sample values.

## Proposed fix

Proposal: change them to "e.g. 72.8", "e.g. 134" and "e.g. 72", or drop the Round total placeholder since par is shown beside it. `AddCourseSheet.tsx:218` ("Blue" for tee name) is a name, not a number; leave it or prefix it the same way for consistency.

## Acceptance criteria

- [ ] No numeric placeholder in `AddCourseSheet.tsx` or `LiveRound.tsx` is a bare number.
- [ ] A test asserts the placeholders begin with "e.g." (or are absent).

## Verify

- `npm run test:file -- src/clubhouse/screens/rounds/setup/__tests__/setup-keyboards.test.tsx src/clubhouse/screens/tournaments/__tests__/live-phone.test.tsx`
- Both fixtures at 402 × 874 (WebKit).

## Links

- `docs/clubhouse/CLUBHOUSE_AUDIT_2026-12-10.md` data bug DB5 (closed for `Golf.tsx:48, 52`; these three were not in it).
- Tracking: ISSUE_TRACKING
