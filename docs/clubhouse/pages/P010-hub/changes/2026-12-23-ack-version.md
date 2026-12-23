# P010 — Changelog

## 2026-12-23 — "Got it" counts only for the words on screen

```text
Design package: none (second review of #3153)
PR/commit:      agent/team-hub-ack-version (#3195)
Contract IDs:   CH-10002 reworded when the post changed
Actions:        none
Data impact:    none; acknowledgeAnnouncement takes an optional version
Held items:     none
```

### Changed

- "Got it" sends which words the player had on screen. If the post's title or
  message changed since, nothing is saved, the page reads the new words, and
  the message is "This post changed" / "Read it again, then tap Got it."
- A screen that sends no version (Home, Messages, CoachHelm) saves as before.

### Verification

- `acknowledge-announcement.test.ts`, `announcement-version.test.ts`,
  `hub.test.tsx`, `observe-action-result.test.ts`.
