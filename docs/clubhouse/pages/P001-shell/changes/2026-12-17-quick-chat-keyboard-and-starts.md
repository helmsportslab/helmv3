# Quick CoachHelm sheet: composer rides the keyboard, starts show at once

RD-006, PR 1.

- `shell/quick-chat/QuickChatSession.tsx`: with the native keyboard up, the
  composer's bottom edge sits 8 pt above it (measured from the composer, not the
  sheet), follows `--keyboard-height` as it changes, and never re-places the
  sheet's top. The panel is marked `data-fw-keyboard-aware` so the shell does
  not scroll the field into view a second time.
- `shell/quick-chat/QuickChatThread.tsx`: the starts show as soon as the sheet
  opens, before today's thread has been read.
- Shared pieces: `docs/clubhouse/changes/2026-12-17-quick-chat-keyboard-and-starts.md`.
