# Quick chat: option A look and one header

## 2026-12-17: the sheet wears Ask's option A

```text
Design package: RD-006 Build: Quick CoachHelm Ask (PR 2 of 5)
PR/commit: claude/rd-006-quick-ask-2-look
Contract IDs: C-1, C-2, C-3, C-4
Actions: none
Data impact: none
Held items: none
```

### Changed

- `shell/quick-chat/QuickChatSession.tsx`: the panel takes Ask's option A
  scope (`ch-ask ch-ask-a`). The header is one row for the whole sitting:
  the brass CoachHelm wheel, "CoachHelm", New chat, "Open in Ask" with its
  words on the phone too, Close. New chat is always in the row, dimmed until
  there is a turn. The activity island slot and the green-disc ball mark are
  gone from the header.
- `shell/quick-chat/QuickChatThread.tsx`: the thread is drawn in the option A
  look (`AskLook` is `a`). The island is not drawn in the header: each turn
  draws its steps in the thread, as the Ask page does.
- `styles/coachhelm-ask-a.css`: the page-level rules that repaint the bar and
  canvas now match `.ch-ask-a:not(.qc)`, so the sheet never repaints the app
  behind it.
- `styles/quick-chat.css`: paper ground, radius 28 (24 on a desk), grab
  36 by 5, header 56 high with a fixed 17 px title and 15 px pill label
  (chrome does not grow with Text Size), 44 by 44 targets, option A's
  composer and send colours.
- `preview/PreviewQuickChat.tsx`: a fresh preview sheet has no conversation,
  as in the app.

### Why

- RD-006 C-1 to C-4: the sheet should match the page it opens, and its
  header should never change while a turn runs.

### Verification

- `quick-chat/__tests__/option-a-header.test.tsx`.
