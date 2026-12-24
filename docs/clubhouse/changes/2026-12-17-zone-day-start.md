# Shared pieces — 2026-12-17 — the start of a day in a zone

- `lib/dates.ts`: new `zoneDayStart(day, timeZone)`, the first instant of a
  calendar day in a time zone. The section menu uses it to turn an all-day
  event's or a trip's days into real bounds in the team's zone.
