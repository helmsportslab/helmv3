TITLE: Clubhouse · Calendar inspector (both, desk): green Today plate says "Nothing on the team calendar today" and offers no next event
LABELS: clubhouse, kind:ui-ux, product:golfhelm, role:coach, role:player, surface:calendar, severity:p2, source:claude

## Where

- Production route: `/golf/dashboard/calendar` (desk, the inspector panel beside the grid)
- Preview fixture: `/clubhouse-preview/calendar?state=empty` shows the empty plate with no events at all. No existing fixture state is known to draw "nothing today, events later this week"; adding one is part of acceptance. The fixtures fix today at 2026-10-14 (`fixtures-calendar.ts:119`).
- Role: both (the Summary component is shared)
- Viewport: desk 1440 × 900 (Chromium)
- Theme: light and dark (not theme-specific)

## Screenshots

SCREENSHOTS_PENDING
- coach-desk-light: the inspector's green plate reading "Nothing on the team calendar today" while the grid shows events later in the week
- player-desk-light: the same plate on the player's calendar

## Steps to reproduce

1. Run the preview server.
2. Open `/clubhouse-preview/calendar?state=empty` at 1440 × 900 in Chromium (or the new fixture state with events after today only).
3. Look at the top of the inspector panel.

## Actual

The lit green plate reads "Today · <day> <date>", the time, and the title "Nothing on the team calendar today" (CH-6302). It has no button and does not name the next event, even when the week has events after today.

## Expected

The panel's one green plate leads with something the reader can act on. When today is empty, it names the next upcoming event with its open button ("Next: <day> <date> · <event>"), and says "Nothing in the next 7 days" only when there is none.

## Measurements

None measured. The plate is the panel's green feature surface (`.ch-in__today`).

## Code

- `src/clubhouse/screens/calendar/inspector.tsx:224-248` (`Summary`): https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/screens/calendar/inspector.tsx#L224-L248
  - `:227` `today` holds only today's events; `:228` `next` is found only inside `today`.
  - `:244` the CH-6302 title.
- Test that should catch it: a new `Summary` test beside `src/clubhouse/screens/calendar/__tests__/`.

## Cause

`next` is computed from today's events only (`inspector.tsx:228`), so an empty today has no fallback, and the plate spends its space on a negative.

## Proposed fix

Proposal: in `Summary`, when `today.length === 0`, find the first event after today in `events` (same type filter as `:227`), title the plate with it and show its open button. Fall back to "Nothing in the next 7 days" only when none is within seven days. The green plate itself is an owner decision (comment at `inspector.tsx:235`, 2026-10-08); keep it.

## Acceptance criteria

- [ ] A fixture state draws a week with no event today and at least one later event.
- [ ] In that state the plate names the next event (day, date, title) and has a button that opens it.
- [ ] With no event in the next seven days the plate reads "Nothing in the next 7 days".
- [ ] With events today the plate is unchanged.
- [ ] A unit test covers the three cases.

## Verify

- `npm run test:file -- src/clubhouse/screens/calendar/__tests__/` (the new Summary test)
- `npx playwright test -c playwright.clubhouse.config.ts`
- The fixture at 1440 × 900 (Chromium), light and dark.

## Links

- Not a numbered 12-10 audit finding; found in the 2026-12-11 design review and confirmed in code on `b0a82e2`.
- Related: ISSUE_CAL_LIST.
- Tracking: ISSUE_TRACKING
