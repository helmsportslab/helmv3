# Clubhouse changes

## 2026-12-23 — Kept scores go with their writer, and a second tap is heard

- `lib/kept-scores.ts`, `lib/kept-ticks.ts` and `lib/send-kept-scores.ts`: a
  practice score or tick entered with no signal waits on the phone and goes out
  only while the person who entered it is signed in. A score that the server
  refused stays on its row. Signing out clears them all.
- `lib/nav-once.ts`: a page opened by a button's own code is held only where
  that tap landed, so a tap somewhere else a moment later goes through
  (calendar-50). A double tap still opens a page once.
- `styles/class-awareness.css`: one quiet line in place of the class panel when
  no term is set up.
