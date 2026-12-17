# P013 — Changelog

## 2026-12-17 — CoachHelm Ask option A, step 1: tokens, shell and flag

```text
Design package: docs/clubhouse/coachhelm-ask (option A, BUILD step 1)
PR/commit:      agent/coachhelm-ask-1-shell
Contract IDs:   none new
Actions:        none
Data impact:    none
Held items:     OPEN-DECISIONS 1-15 stay with the owner
```

### Changed

- New flag `clubhouse_coachhelm_ask_v2` (off everywhere). With it on, the coach
  route passes `look='a'` to `Ask`, and `Ask` sets `data-ask-look="a"` and the
  class `ch-ask-a` on its `<main>` (home, thread, failed and no-roster). The
  player Ask never takes the look.
- `styles/coachhelm-ask-a.css` (new), scoped to `.ch-ask-a`, a class it owns, so
  the stylesheet never anchors another Ask stylesheet's class: paper workspace
  and white cards, the composer as a white 26 pt pill on the card shadow, Send
  as a 36 pt green circle that is also Stop, the coach's bubble at 82% with
  its tail corner, and a 40 pt fade above the solid dock (124 pt in all from
  the screen's edge).
- On phone only, the shell's bar, lip and bell ring turn paper with a hairline
  under the bar while option A is showing.
- Preview: `/clubhouse-preview/coachhelm-ask?look=a` renders option A.

### Why

- Owner's pick of option A (16 Dec 2026), BUILD.md step 1. With the flag off,
  nothing renders differently.

### Verification

- `coachhelm-ask-a-wiring.test.tsx` (the route passes the look only with the
  flag on and only to coaches; every option A selector is scoped; the palette
  has a dark value for each colour) and `coachhelm-ask.test.tsx`.
- Chromium at 390 x 844 and 1440 x 900, light and dark, against today. WebKit is
  not installed in this environment and was not run.
