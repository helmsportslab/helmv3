# Ask thread in the quick sheet: option A

RD-006, PR 2.

- `shell/quick-chat/QuickChatThread.tsx` draws the shared Ask thread with
  `AskLook` set to `a`, so the sheet's answers, cards and notices match the
  Ask page. The Ask page itself is unchanged.
- `styles/coachhelm-ask-a.css`: the rules that reach the app's bar and canvas
  no longer match the quick sheet's scope.
- Shared pieces:
  `docs/clubhouse/changes/2026-12-17-quick-chat-option-a-look.md`.
