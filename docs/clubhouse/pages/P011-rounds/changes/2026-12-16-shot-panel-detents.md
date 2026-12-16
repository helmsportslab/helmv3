# Course view: the shot list drags between detents

- The shot list at the foot of the course view follows a finger on its
  grab. It rests folded, raised, or between them showing a third of the
  view when the list is tall enough. A flick goes on to the next detent the
  way it was thrown, on the smooth spring from the finger's speed, and
  landing on another detent snaps (`snap`).
- Only the grab starts a drag, so the map keeps every pan. A tap on the
  grab still folds or raises the list, with the selection tick.
- The middle detent is reached only by dragging: a tap, the keyboard and
  VoiceOver fold or raise the list. At the middle a long list's last rows
  sit below the screen; drag it up to raised to read them.
- A landing waits in place until its class is on the page, and a tap while
  it settles catches it first, so it never jumps.
- Nothing about scoring or saving changed: the course view only shows.
- Reduce Motion: the same drag; the landing is at once.

Code: `lib/panel-drag.ts`, `panelStops` and `panelDetentLands` in
`lib/gesture-rules.ts`, `CourseView.tsx`, `rounds-track.css`.
Verification: `lib/__tests__/panel-tab-rules.test.ts`, Playwright WebKit at
402x874.
