# P001 — Changelog

## 2026-12-23 — The bell's number and its old rows say what they are

```text
Design package: none (Messages fixes, items 29, 30, 31)
PR/commit:      claude/youthful-pasteur-u8jaek
Contract IDs:   none
Actions:        none
Data impact:    a nightly job sets read_at on reminder rows of ended events
Held items:     none
```

### Changed

- The bell's number leaves chat message rows out (Messages counts those). The
  rows stay in the bell's list, unread until opened.
- The row that stands for everything older than 30 days says what it holds
  ("3 older messages", or "7 older updates" with each kind named) and opens
  where most of them are. It said "calendar" for all of them.
- A new nightly job (`/api/cron/event-reminder-read`) marks an event's reminder
  rows read once the event has ended. They stayed "new" for 30 days.

### Verification

- `bell-number-and-older-summary.test.ts`, `shell.test.tsx` (CH-1307),
  `api/cron/event-reminder-read/__tests__`.
