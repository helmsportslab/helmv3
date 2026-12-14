# Calendar Today plate: a running or all-day event keeps the day open

- The Today plate no longer says "Done for today" while today's last timed
  event is still running, or when today holds only an all-day event. It now
  says "Done for today" only once every timed event has ended
  (`Summary` in `screens/calendar/inspector.tsx`). Codex flagged it on the
  merge train (#3004).

Verification: two new cases in `__tests__/calendar.test.tsx`,
`npm run check:changed`.
