TITLE: Clubhouse · CoachHelm Team (coach, desk): a lone "Re-check reads" card under the board when the team record is empty
LABELS: clubhouse, kind:ui-ux, product:golfhelm, role:coach, severity:p2, source:claude

## Where

- Production route: `/golf/dashboard/coachhelm` (Team view)
- Preview fixture: `/clubhouse-preview/coachhelm-team`. **No fixture state draws this**: every board state has a record; the `record: null` at `src/clubhouse/preview/fixtures-coachhelm-team.ts:178` is inside the brief, not the board. Adding a fixture state is part of acceptance.
- Role: coach
- Viewport: desk 1440 × 900 (Chromium). The same element renders on the phone (`TeamBoard.tsx:497`); check it there too.
- Theme: not theme-specific

## Screenshots

SCREENSHOTS_PENDING
- coach-desk-light: from the new fixture state, the bottom of the board with the card that holds only the Re-check button, outlined
- coach-phone-light: the same state on the phone, if it renders there

## Steps to reproduce

1. Run the preview server.
2. Open the new fixture state (for example `/clubhouse-preview/coachhelm-team?state=norecord`) at 1440 × 900 in Chromium.
3. Scroll to the bottom of the board.

## Actual

Under the board sits a card whose only content is the Re-check reads control.

## Expected

Re-check reads sits with the thing it acts on: the page head's actions on the desk, or the Today card's footer. A card that holds one button and no content reads as a layout fault.

## Measurements

- Cards rendered for this state: one card with one control and no text of its own.

## Code

- `src/clubhouse/screens/coachhelm/team/TeamBoard.tsx:340-341` (where Re-check is built and its intended home): https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/screens/coachhelm/team/TeamBoard.tsx#L340-L341
- `TeamBoard.tsx:487-488` (the orphan card): https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/screens/coachhelm/team/TeamBoard.tsx#L487-L488
- `TeamBoard.tsx:494-504` (rendered after the body, phone and desk): https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/screens/coachhelm/team/TeamBoard.tsx#L494-L504
- Test to extend: `src/clubhouse/screens/coachhelm/team/__tests__/team-board-states.test.tsx`.

## Cause

Re-check lives in the record card's footer (AC-RECORD-04). When `data.record` is null (for example the track record is not on yet), `TeamBoard.tsx:488` wraps it in a card of its own, `ch-htb-orphan-rck`, and renders it after the board (QA-9 kept it from sitting loose on the page).

## Proposed fix

Proposal: with no record, render Re-check reads in the desk `DeskTop` actions (beside the scope line in `CoachHelmHead`) or in the Today card's footer, and drop the orphan card. On the phone, put it in the head's actions too.

## Acceptance criteria

- [ ] A fixture state draws the board with `record: null` and a roster, so the orphan card shows before the fix.
- [ ] After the fix, no card on the board holds only the Re-check control, at desk or phone.
- [ ] Re-check reads is still reachable and works in that state.
- [ ] `team-board-states.test.tsx` asserts the placement with `record: null`.

## Verify

- `npm run test:file -- src/clubhouse/screens/coachhelm/team/__tests__/team-board-states.test.tsx`
- `npx playwright test -c playwright.clubhouse.config.ts`
- The new fixture state at 1440 × 900 (Chromium) and 402 × 874 (WebKit).

## Links

- Not a numbered 12-10 audit finding; from the 2026-12-11 design review, confirmed in code on `b0a82e2`.
- Related: ISSUE_CH_HEAD (the desk head that could hold the action).
- Tracking: ISSUE_TRACKING
