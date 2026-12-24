# Quick chat: the composer

## 2026-12-17: option A's field, five lines, eased growth

```text
Design package: RD-006 Build: Quick CoachHelm Ask (PR 4 of 5)
PR/commit: claude/rd-006-quick-ask-4-composer
Contract IDs: I-6, I-10, A-7, A-11
Actions: none
Data impact: none
Held items: none
```

### Changed

- `shell/quick-chat/composer-grow.ts`, `QuickChatThread.tsx`: the field grows
  with its words to five lines (it stopped near three and a half), then the
  sixth scrolls inside it. The growth is eased on `--ch-dur-keyboard-ios`
  and `--ch-ease-keyboard` as a Web Animation on the field's height, so it
  keeps pace with the composer riding the keys. It is not a CSS transition:
  `clubhouse:css` forbids a new layout transition. Reduce Motion and
  Animations off jump to the new height. Whoever changes the words (typing,
  dictation, a start, the send that empties the field) gets the same ease.
- `styles/quick-chat.css`: the field is 56 high on `--ch-type-ask-body`, so
  its text grows with Text Size and is never under 16 px; the plus is a
  plain 44 by 44 key. New token: `--ch-radius-qccomposer`.
- `docs/clubhouse/coachhelm-chat-v3/MOTION.md`: the sheet row names the
  field's growth.

### Why

- RD-006 I-6 (composer text did not scale), I-10 (growth jumped and stopped
  early).

### Verification

- `quick-chat/__tests__/composer-grow.test.ts`.
