# P007 — Changelog

## 2026-12-16 — Messages: Report, Block and a coach's Remove message (App Store 1.2)

```text
Design package: none (the section's HoldLift rows, the bubble Menu, FormSheet, ActionSheet, Modal)
PR/commit:      agent/ugc-safety
Contract IDs:   CTL-P007-160 to CTL-P007-164; CH-7032, CH-7033, CH-7034, CH-7505 to CH-7508
Actions:        reportGolfMessage, blockGolfUser, unblockGolfUser, moderateDeleteGolfMessage, getGolfMessageSafety
Data impact:    two new tables and three functions (20261216120000, HELD)
Held items:     20261216120000_golf_ugc_reports_blocks.sql; until it is applied no row below is offered
```

### Changed

- Someone else's message (hold on the phone, the menu on desktop) offers Report…, Block {first name} and, for a
  coach, Remove message. Your own messages, failed or waiting ones and deleted ones offer none of them.
- Report… opens "Report message" (CH-7506): six reasons, an optional note, Send. After Send the message is hidden
  for the reporter and "Thanks. We review reports within 24 hours." (CH-7505) offers to block the sender.
- Block (CH-7507) says what it does before it happens. A blocked person's messages are not drawn for the blocker in
  any conversation (first read, realtime and search), they are never shown typing, the inbox row says "Message from someone you blocked" in place of
  their last message, and they are not offered in New message. Coach announcements are never hidden.
- Remove message (CH-7508, coaches) removes it for everyone; it shows as a deleted message.
- Messages, edits and polls with slurs or explicit sexual terms are refused by the server with "This has language
  GolfHelm doesn’t accept. Change it, then try again." (the existing send-refused path).
