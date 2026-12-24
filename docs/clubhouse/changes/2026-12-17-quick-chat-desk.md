# Quick chat: the desk sheet

## 2026-12-17: 520 wide, content tall while fresh, a 2 by 2 grid of starts

```text
Design package: RD-006 Build: Quick CoachHelm Ask (PR 5 of 5)
PR/commit: claude/rd-006-quick-ask-5-desktop
Contract IDs: C-7, I-14, A-14
Actions: none
Data impact: none
Held items: none
```

### Changed

- `styles/quick-chat.css`: on a desk the sheet is 520 wide (it was 432) with
  radius 24. While it is fresh (`data-fresh`) it is only as tall as its
  greeting and starts; from the first send it takes the desk height rule,
  `min(640px, 100dvh - top - 22px)`. The four starts are a 2 by 2 grid of
  cards. New Chat returns it to fresh.
- `shell/quick-chat/QuickChatSession.tsx`, `QuickChatThread.tsx`: the thread
  reports whether the sheet is fresh; the frame's change of height is eased
  on `--ch-dur-keyboard-ios` and `--ch-ease-keyboard` as a Web Animation
  (`composer-grow.ts` `easeHeight`), not a CSS transition (`clubhouse:css`
  forbids a new layout transition). Reduce Motion and a closed sheet jump.
- `shell/quick-chat/qc-seam.tsx`, `preview/fixtures-quick-chat.ts`: preview
  states `typing-kb`, `offline` and `long-question`, so the keyboard, offline
  and five-line checks can be captured without a script.
- `docs/clubhouse/coachhelm-chat-v3/QUICK-CHAT.md`: the desk size row.

### Why

- RD-006 C-7, I-14: the desk sheet was a phone column with an empty band
  above its starts.

### Verification

- `quick-chat/__tests__/desk-sheet.test.tsx`.
