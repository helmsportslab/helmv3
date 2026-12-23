# Quick chat: the fresh sheet

## 2026-12-17: a greeting, and the starts in one card

```text
Design package: RD-006 Build: Quick CoachHelm Ask (PR 3 of 5)
PR/commit: claude/rd-006-quick-ask-3-fresh
Contract IDs: C-5, C-6
Actions: none
Data impact: none
Held items: none
```

### Changed

- `shell/quick-chat/QuickChatThread.tsx`: a fresh sheet opens on the app's
  one greeting (`getGreeting(timeOfDayForHour(hour))`, then the coach's first
  name from the signed-in user) and "What should we look at?" in the second
  tone. With no first name the greeting drops it. The starts are today's,
  unchanged, drawn under it.
- `shell/quick-chat/qc-seam.tsx`, `preview/fixtures-quick-chat.ts`: the
  preview seam carries `firstName` and `hour`, so a capture says the same
  words at any time.
- `styles/quick-chat.css`, `styles/tokens.css`: the starts are one white card
  with row dividers (title over description, a chevron), the body takes a
  20 px page edge while fresh, and the greeting uses `--ch-type-ask-greeting`.
  New tokens: `--ch-radius-qcblock`, `--ch-shadow-qc-card`.
- The placeholder was already "Ask about your team" while fresh and "Ask a
  follow-up" after; this change keeps it.
- Today's thread, when it arrives after the sheet opened, replaces the fresh
  column on the 180 ms fade the sheet already had (`data-late`).

### Why

- RD-006 C-5, C-6: the sheet opened without a welcome.

### Verification

- `quick-chat/__tests__/fresh-sheet.test.tsx`.
