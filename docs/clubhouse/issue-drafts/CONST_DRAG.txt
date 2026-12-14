TITLE: Clubhouse · Settings CoachHelm priorities (coach, phone): reordering is touch-and-hold drag only; the Move up and Move down buttons are hidden from touch
LABELS: clubhouse, kind:bug, product:golfhelm, role:coach, surface:mobile, needs-device-check, severity:p2, source:claude

## Where

- Production route: `/golf/dashboard/settings` > CoachHelm > Priorities, on a phone
- Preview fixture: `/clubhouse-preview/settings?section=coachhelm`
- Role: coach
- Viewport: phone 402 × 874 (WebKit, iPhone 17 Pro). Desk is not affected: it draws visible up and down arrows.
- Theme: not theme-specific

## Screenshots

SCREENSHOTS_PENDING
- coach-phone-light: the Priorities list with each row's grip handle outlined; no other control on the row
- coach-desk-light: the same list at 1440 × 900 with the visible ArrowUp and ArrowDown buttons outlined, for contrast
- coach-phone-light: the accessibility tree (WebKit inspector) showing the two "Move … up/down" buttons present but visually hidden

## Steps to reproduce

1. Run the preview server and open `/clubhouse-preview/settings?section=coachhelm` at 402 × 874 in WebKit with touch emulation.
2. Try to move the second priority above the first with single taps only.
3. Tap the grip handle; tap the row.

## Actual

The only visible control is the grip handle ("Reorder {priority}", `Reorder.tsx:248-250`). A row moves only after a 250 ms touch-and-hold followed by a drag (`HOLD`, `Reorder.tsx:37`). The single-tap alternatives exist ("Move {priority} up" and "Move {priority} down", `Reorder.tsx:251-258`) but sit inside `.ch-sr-only--focusable`, which becomes visible only on `:focus-visible` (`base.css:213-214`, `settings.css:1410-1417`). A finger tap never gives them keyboard focus, so a sighted touch user who cannot hold and drag has no way to reorder. The hint names only the drag and the keyboard (`HINT`, `Reorder.tsx:71`).

## Expected

Every drag has a single-tap alternative that a pointer user can see and hit, as the desk list already has (`CoachHelm.tsx:318-319`).

Constitution: Article II, row "2.5.7 Dragging movements": "Every drag (reorder, swipe row, calendar) has a tap alternative". WCAG 2.5.7 is Level AA, and Appendix A has no automated check for it, so only a manual pass finds it.

## Measurements

- Phone: 1 visible control per row (the 44 px grip); 2 hidden buttons per row, revealed only on keyboard focus.
- Desk: 2 visible 30 px icon buttons per row (`IconButton size="sm"`; their size is ISSUE_TAP's subject).
- Not tried on a real iPhone with VoiceOver off; measured from source on `b0a82e2`.

## Code

- `src/clubhouse/screens/settings/phone/Reorder.tsx:37` (hold constraint): https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/screens/settings/phone/Reorder.tsx#L37
- `src/clubhouse/screens/settings/phone/Reorder.tsx:71-78` (hint and doc comment): https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/screens/settings/phone/Reorder.tsx#L71-L78
- `src/clubhouse/screens/settings/phone/Reorder.tsx:248-258` (handle and hidden buttons): https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/screens/settings/phone/Reorder.tsx#L248-L258
- `src/clubhouse/styles/base.css:212-221` (`.ch-sr-only--focusable` reveal on focus only): https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/styles/base.css#L212-L221
- `src/clubhouse/screens/settings/phone/CoachHelmPhone.tsx:46` (where it is used): https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/screens/settings/phone/CoachHelmPhone.tsx#L46
- Desk version with visible buttons, `src/clubhouse/screens/settings/CoachHelm.tsx:306-322`: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/screens/settings/CoachHelm.tsx#L306-L322
- Test that should catch it: `src/clubhouse/__tests__/settings.test.tsx` (it renders `.ch-setm-rank`).

## Cause

The phone ranker copies iOS's edit-mode reorder (hold the grip, drag) and keeps the step buttons for keyboard and VoiceOver only, so they were hidden like screen-reader text. 2.5.7 needs the alternative to work for a single pointer too.

## Proposed fix

Proposal:
- Make a tap on the grip open a small menu (the app's `Menu`) with "Move up", "Move down", "Move to top", keeping hold-and-drag as is; or
- Show two compact chevron buttons on each row (as the desk does), with 44 px hit areas, and keep the grip for drag.
- Mention the tap path in the hint: "Touch and hold to drag, or tap the handle to move a step."

## Acceptance criteria

- [ ] On the phone, a priority can be moved up and down with single taps only, with no hold and no drag, and with VoiceOver off.
- [ ] The tap targets are at least 44 × 44 px.
- [ ] Hold-and-drag still works, with its selection haptic.
- [ ] `settings.test.tsx` asserts the tap path moves a row and saves once.
- [ ] Checked on a real iPhone.

## Verify

- `npm run test:file -- src/clubhouse/__tests__/settings.test.tsx`
- `npx playwright test -c playwright.clubhouse.config.ts`
- `/clubhouse-preview/settings?section=coachhelm` at 402 × 874 (WebKit, touch); real iPhone.

## Links

- WCAG 2.2 SC 2.5.7 Dragging Movements: https://www.w3.org/TR/WCAG22/#dragging-movements
- Related: ISSUE_TAP (the desk arrows are 30 px).
- Tracking: ISSUE_TRACKING
