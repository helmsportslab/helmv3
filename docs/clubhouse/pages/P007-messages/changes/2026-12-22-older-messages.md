# P007 — Changelog

## 2026-12-22 — A conversation opens past its newest 200 messages

```text
Design package: docs/clubhouse/pages/P007-messages/DESIGN.md
PR/commit:      claude/project-thread-m62o5x
Contract IDs:   CH-7035, CH-7220
Actions:        CTL-P007-131 (a quoted message further back can be opened)
Data impact:    reads older pages of golf_messages; no write changed
Held items:     none
```

### Changed

- Scrolling up loads older messages, 50 at a time, back to the first one. The
  message being read stays where it is as they go in.
- The first message has "Start of the conversation" above it once older pages
  were read.
- A search result or a quoted message further back opens at that message.
  When it is gone, a notice says so (CH-7035).
- A page that doesn't load says so above the messages, with "Try again"
  (CH-7220).

### Verification

- `src/hooks/golf/__tests__/use-golf-messages.older-pages.test.tsx`
- `src/clubhouse/__tests__/messages-thread-history.test.tsx`
