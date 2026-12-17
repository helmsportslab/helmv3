# P007 — Changelog

## 2026-12-12 — An empty conversation is one quiet line and the composer

```text
Design package: issue #2958 (DESIGN_LANGUAGE §9, one empty state)
PR/commit:      agent/ch-dec12-lanes (from agent/ch-messages-empty-dm)
Contract IDs:   70404 (CH-7304)
Actions:        none
Data impact:    none
Held items:     none
```

### Removed

- `HelloCard` (MSG-222, MSG-FRESH-01 to 03): the 72 px coin, the name, "{role}
  · No messages yet" and the three canned starters per role ("Nice round. What
  clicked?" was offered whether or not the player had played). The composer pop
  on a starter (MOT-EMP-3) goes with it, and so do the `.ch-msv-hello*` and
  `.ch-msd-hello` rules in `messages.css`, `messages-thread.css` and
  `messages-details.css`. Control CTL-P007-006 is gone.

### Changed

- `thread/ThreadScroller.tsx` (CH-7304): a direct conversation and a group with
  no messages draw the same `EmptyState compact kind="first-run"` line: "No
  messages with Jack yet" or "No messages in Qualifiers yet". The header already
  shows who it is.
- `thread/Thread.tsx`: on desktop the composer takes focus once the thread has
  loaded empty. The phone thread does not, and neither does the desk layout on
  a touch screen (an iPad held wide; `touchKeyboard()`, a coarse pointer), so
  the on-screen keyboard never comes up uninvited.

### Verification

- `messages.test` › CH-7304 (the line and the focused composer; the phone
  thread and the desk on a coarse pointer leave the composer unfocused) and
  `messages-player-session` › an empty conversation (no starter text for a
  coach or a player; a direct conversation and a group draw the same markup).
- `/clubhouse-preview/messages?state=design&view=fresh` in WebKit 402 × 874 and
  Chromium 1440 × 900, light and dark.
