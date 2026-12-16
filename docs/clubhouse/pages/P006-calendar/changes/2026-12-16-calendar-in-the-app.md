# Calendar in the iPhone app: Subscribe and Add to Calendar (NA-5, NA-6)

- Subscribe opens Calendar's own Subscribe prompt in the app too, on a build that hands `webcal://` links to iOS
  (`webcalV1`, `HelmLinksPlugin` in `GolfBridgeViewController.swift`). Older builds keep Copy link
  (`opensWebcal` in `screens/calendar/add-to-calendar.ts`).
- Add to Calendar is offered in the app on a build with iOS's New Event sheet (`calendarEventV1`, iOS 17+), on the
  web's terms (an event still ahead, no live feed). It reads the event as the calendar file gives it
  (`/api/calendar/events/<id>/ics?format=json`, the same access) and opens the sheet filled in. Saved plays
  `success`; cancelled is silent; a failure plays `error` and the peek's toast says nothing was added
  (`addToCalendarInApp`, `screens/calendar/peek.tsx`).
- Part of the native premium pass (`docs/clubhouse/changes/2026-12-16-native-premium-pass.md`), held for an App
  Store build.

Verification: `__tests__/add-to-calendar.test.tsx`, `__tests__/add-to-calendar-app.test.ts`, the ics route's tests,
`src/lib/calendar/__tests__/event-draft.test.ts`, `npm run check:changed`. Needs a device pass for both sheets.
