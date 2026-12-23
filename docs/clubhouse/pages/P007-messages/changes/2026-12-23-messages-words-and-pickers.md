# P007 — Changelog

## 2026-12-23 — Players get their own words, and New message lists everyone

```text
Design package: none (Messages fixes, items 35, 36, 42, 51)
PR/commit:      claude/youthful-pasteur-u8jaek
Contract IDs:   none new; CH-7309, CH-7305, CH-7502 reworded
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- A player's first screen says "Message a teammate or a coach. The whole team
  is in the Team Channel." Leaving a group says "Only the coach who made this
  group can add you back."
- New message lists everyone on the team, desktop and phone. Picking someone you
  already write to opens that chat. It left them out, then could say there was
  no one.
- Switching the message type keeps the people already chosen (a direct message
  keeps the first).
- The desktop list's "didn't load" notices have the list's 16px at each side.

### Verification

- `messages.test.tsx`, `messages-rail-notice-css.test.ts`.
