TITLE: Clubhouse · Calendar List (both, phone and desk): blank list with a lone "Show N earlier days" button when the range holds only past events
LABELS: clubhouse, kind:ui-ux, product:golfhelm, role:player, role:coach, surface:calendar, severity:p2, source:claude

## Where

- Production route: `/golf/dashboard/calendar` (List view; the player's home view on phone)
- Preview fixture: `/clubhouse-preview/calendar-player?view=list&date=<date>` (player); the coach shares the code at `/clubhouse-preview/calendar?view=list&date=<date>`
- The fixtures fix "today" at 2026-10-14 (`src/clubhouse/preview/fixtures-calendar.ts:119`). No existing fixture state is known to hold a List range whose events all fall before that day; adding one is part of acceptance.
- Role: both
- Viewport: phone 402 × 874 (WebKit, iPhone 17 Pro) and desk 1440 × 900 (Chromium)
- Theme: light and dark (not theme-specific)

## Screenshots

SCREENSHOTS_PENDING
- player-phone-light: the List view with only past events in range, outlining the single "Show N earlier days" ghost button on the bare page
- player-desk-light: the same at 1440
- coach-desk-light: the coach's List in the same state, to show both roles share it

## Steps to reproduce

1. Run the preview server (`docs/clubhouse/ORIENTATION.md`, "How to look at a screen without production").
2. Open `/clubhouse-preview/calendar-player?view=list` with a `date` whose List range ends before the fixture's today (2026-10-14), or add the fixture state described under Acceptance.
3. Look at the List body.

## Actual

The list draws no days. The only thing in the body is a small ghost button, "Show N earlier days", on the page paint with no card or message.

## Expected

When no event is today or later, the List shows the CH-6301 empty state on the calendar's card surface ("Nothing on the calendar in this range"), with "Show N earlier days" as that empty state's action. Law 1 (`design/refresh/DESIGN_LANGUAGE.md:25`): text and controls sit on a surface.

## Measurements

- The button is `size="sm"`: 30 px tall (`ui.css:45-47`), under the 44 pt target. Tracked separately in ISSUE_TAP.
- `.ch-ag` has no surface of its own (`calendar.css:1788`).

## Code

- `src/clubhouse/screens/calendar/Calendar.tsx:1460-1462` (desk caller): https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/screens/calendar/Calendar.tsx#L1460-L1462
- `src/clubhouse/screens/calendar/CalendarPhone.tsx:206-210` (phone caller): https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/screens/calendar/CalendarPhone.tsx#L206-L210
- `src/clubhouse/screens/calendar/views.tsx:804-820` (`AgendaView` hides past days and draws the button): https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/screens/calendar/views.tsx#L804-L820
- Test that should catch it: `src/clubhouse/screens/calendar/__tests__/calendar-audit-screens.test.tsx` or a new `AgendaView` test.

## Cause

Both callers render `AgendaView` when `events.some((e) => e.date >= now.date) || events.length`, which reduces to `events.length > 0`. `AgendaView` then keeps only days `>= now.date` unless `early` is set (`views.tsx:807`). With only past events, `list` is empty and only the button renders. With zero events the EmptyState does render, so the bug is "no upcoming events", not "no events". The comment at `CalendarPhone.tsx:207-208` cites calendar audit F22 as the reason for listing a past-only range; the current code hides those days by default instead.

## Proposed fix

Proposal:
- In `AgendaView`, when `list.length === 0` and `past.length > 0`, render the CH-6301 EmptyState inside `.ch-cal-surface` with the earlier-days button as its action.
- Or change both callers' condition to `events.some((e) => e.date >= now.date)` and pass the "Show earlier" control into the empty state.
- Keep the button inside the agenda's card in every case.
- A coach's empty state should also offer "New event" (the coach-side copy at `CalendarPhone.tsx:209` already describes publishing).

## Acceptance criteria

- [ ] A fixture state (for example `calendar-player?state=pastonly` and the coach's `calendar?state=pastonly`) draws a List range whose events are all before today.
- [ ] In that state the List shows the CH-6301 empty state on a card, with "Show N earlier days" inside it.
- [ ] Pressing the button lists the past days on the same card.
- [ ] With zero events the existing CH-6301 empty state is unchanged.
- [ ] A unit test renders `AgendaView` (or the callers) with only past events and asserts the empty state and the button.

## Verify

- `npm run test:file -- src/clubhouse/screens/calendar/__tests__/calendar-audit-screens.test.tsx`
- `npx playwright test -c playwright.clubhouse.config.ts`
- The new fixture state at 402 × 874 (WebKit) and 1440 × 900 (Chromium).

## Links

- `docs/clubhouse/CLUBHOUSE_AUDIT_2026-12-10.md` finding #16 (partly open: "List's days still sit under their rules on the paint").
- Related: ISSUE_TAP (the 30 px sm button), ISSUE_CAL_INSPECTOR.
- Tracking: ISSUE_TRACKING
