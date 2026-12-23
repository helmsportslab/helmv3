# Quick chat: keyboard and starts

## 2026-12-17: composer 8 pt above the keyboard, starts at once, one error line

```text
Design package: RD-006 Build: Quick CoachHelm Ask (PR 1 of 5)
PR/commit: claude/rd-006-quick-ask
Contract IDs: I-1, I-2, I-4, I-7, I-12, I-13
Actions: none
Data impact: none
Held items: none
```

### Changed

- `shell/quick-chat/QuickChatSession.tsx` `ride()`: with the native keyboard
  up (`--keyboard-height`, published by `CapacitorProvider`) the composer's
  drawn bottom is placed 8 pt above the keys, measured from the composer, not
  the sheet. It follows `--keyboard-height` changes and no longer re-places
  the sheet's top for them. The panel carries `data-fw-keyboard-aware`, so the
  shell's scroll-to-focused-field leaves it alone.
- `styles/tokens.css`, `styles/quick-chat.css`: the composer's lift glides on
  `--ch-dur-keyboard-ios` (250 ms) and `--ch-ease-keyboard`, by transform.
  The floor under the thread is set at once: the package animates its
  `padding-bottom` too, but `clubhouse:css` forbids a new layout transition.
  `--ch-ease-keyboard` aliases `--ch-ease-ios`: the package's
  `cubic-bezier(0.38, 0.7, 0.125, 1)` would be a third curve, which
  `motion-durations-pinned.test.ts` forbids. Reduce Motion and Animations off
  keep the composer still.
- `shell/quick-chat/QuickChatThread.tsx`: the starts are drawn as soon as the
  sheet opens, not after today's thread has been read.
- `screens/coachhelm/chat/parts/said-nothing.ts`, `TurnNotice.tsx`,
  `ConfirmCard.tsx`: "Nothing was changed." or "Nothing was saved." is added
  only when the message does not already say it. Shared with the Ask page.

### Why

- RD-006 issues I-1, I-2, I-4, I-12: the keyboard covered the composer, the
  starts waited for the read, and one sentence appeared twice.

### Verification

- `quick-chat/__tests__/keyboard-ride.test.tsx`, `keyboard-css.test.ts`,
  `hit-areas.test.ts`, `chat/__tests__/said-once.test.tsx`.
