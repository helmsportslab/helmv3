TITLE: Clubhouse · Tournaments (player, phone and desk): empty state is a floating trophy tile and one line with no card and no next step
LABELS: clubhouse, kind:ui-ux, product:golfhelm, role:player, role:coach, severity:p2, source:claude

## Where

- Production route: `/golf/dashboard/tournaments`
- Preview fixtures: `/clubhouse-preview/tournament-player?state=empty` (player), `/clubhouse-preview/tournaments?state=empty` (coach)
- Role: player (main case); the coach's twin is listed under Code
- Viewport: phone 402 × 874 (WebKit, iPhone 17 Pro) and desk 1440 × 900 (Chromium)
- Theme: light and dark (not theme-specific)

## Screenshots

SCREENSHOTS_PENDING
- player-phone-light: the whole first screen under the Tournaments head, outlining the 28 px trophy tile and the "No tournaments yet" line sitting on the page paint with no card
- player-desk-light: the same state at 1440, showing the empty state floating in the content column
- coach-phone-light: the coach's "Nothing on the calendar" (CH-16312) in the same shape, for comparison

## Steps to reproduce

1. Run the preview server (`docs/clubhouse/ORIENTATION.md`, "How to look at a screen without production").
2. Open `/clubhouse-preview/tournament-player?state=empty` at 402 × 874 in WebKit.
3. Look under the Tournaments head.

## Actual

A small green tile with a trophy glyph sits above the text "No tournaments yet" and "When your coach sets up an event, it shows here with the days and your scores." The state has no card around it and no button.

## Expected

The empty state sits on a card (law 1, `design/refresh/DESIGN_LANGUAGE.md:25`: text lives on a surface) and offers one next step a player can take. A player cannot create an event, so the step is a quiet action such as "Open Calendar" or "Message your coach", not "New event".

## Measurements

- Glyph tile: 28 × 28 px with a 16 px icon (`ui.css:2714-2723`, `States.tsx:120-122`).
- Card fill: none. Only `.ch-es--page` gets `--ch-card-bg` and `--ch-elevation-card` (`ui.css:2664-2668`).
- Actions passed: 0.

## Code

- `src/clubhouse/screens/tournaments/PlayerEvent.tsx:136-137`: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/screens/tournaments/PlayerEvent.tsx#L136-L137
- `src/clubhouse/ui/States.tsx:48` (default `size = 'section'`): https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/ui/States.tsx#L48
- `src/clubhouse/ui/States.tsx:120-122` (the small glyph): https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/ui/States.tsx#L120-L122
- `src/clubhouse/styles/ui.css:2664-2668` (only the page size gets a card): https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/styles/ui.css#L2664-L2668
- `src/clubhouse/styles/ui.css:2714-2723` (the glyph tile): https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/styles/ui.css#L2714-L2723
- Coach twin, also without an action: `src/clubhouse/screens/tournaments/TournamentsHome.tsx:138` and `:157`: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/screens/tournaments/TournamentsHome.tsx#L138 and https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/screens/tournaments/TournamentsHome.tsx#L157
- Test that should catch it: `src/clubhouse/__tests__/tournaments-player.test.tsx` (and `tournaments-home.test.tsx` for the coach).

## Cause

`PlayerEvent.tsx:137` renders `<EmptyState compact …>` with no `size`, so it takes the default `section` size plus the `line` form. Those forms have no background, so the state sits straight on the page. No `action` or `secondaryAction` is passed.

## Proposed fix

Proposal, not a decision:
- Render the player's empty state with `size="page"` and drop `compact`, so it draws the card with the medallion, as Team Hub's tabs do.
- Pass a quiet `secondaryAction`, for example a button to the Calendar.
- Coach (`TournamentsHome.tsx:138, 157`): same card, with "New event" as the action, since a coach can create one.

## Acceptance criteria

- [ ] At `/clubhouse-preview/tournament-player?state=empty` the empty state sits on a card with `--ch-card-bg` at phone and desk.
- [ ] The player's empty state has exactly one action, and it is not "New event".
- [ ] At `/clubhouse-preview/tournaments?state=empty` the coach's empty state sits on a card and offers "New event".
- [ ] A unit test asserts the empty state's size and action for both roles.
- [ ] Screenshots before and after, phone and desk, in the fixing PR.

## Verify

- `npm run test:file -- src/clubhouse/__tests__/tournaments-player.test.tsx src/clubhouse/__tests__/tournaments-home.test.tsx`
- `npx playwright test -c playwright.clubhouse.config.ts`
- Open both fixtures at 402 × 874 (WebKit) and 1440 × 900 (Chromium), light and dark.

## Links

- `docs/clubhouse/CLUBHOUSE_AUDIT_2026-12-10.md` finding #14 (partly open: the P016 readable-first note fixed `TournamentsHome` layout only; `PlayerEvent.tsx:137` was not covered).
- Tracking: ISSUE_TRACKING
