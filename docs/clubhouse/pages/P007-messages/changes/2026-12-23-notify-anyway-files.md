# P007 — Changelog

## 2026-12-23 — Notify anyway goes with a file too

```text
Design package: none (Messages fixes, item 41)
PR/commit:      claude/youthful-pasteur-u8jaek
Contract IDs:   none
Actions:        none
Data impact:    attachment sends can set golf_messages.notify_anyway (existing column and guard)
Held items:     none
```

### Changed

- With a file attached the composer still offers "Send and notify anyway", and
  the flag is saved and used for that message's alerts, on a retry too. It was
  taken off the screen and the send went without it.

### Verification

- `message-attachments-notify-anyway.test.ts`, `class-awareness-messages.test.tsx`.
