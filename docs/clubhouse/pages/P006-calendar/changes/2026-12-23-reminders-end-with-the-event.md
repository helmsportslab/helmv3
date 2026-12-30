# P006 — Changelog

## 2026-12-23 — A reminder stops being new once its event has ended

```text
Design package: none (the audit's Messages list)
PR/commit:      agent/messages-rest
Contract IDs:   none
Actions:        none
Data impact:    the reminder job marks reminders of ended events read; deletes nothing, sends nothing
Held items:     none
```

### Changed

- A reminder no longer sits in the bell as new for up to 30 days after its event
  (messages-31).

### Verification

- `src/test/api/cron/event-reminders.test.ts`.
