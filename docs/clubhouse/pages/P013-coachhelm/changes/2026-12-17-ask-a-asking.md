# P013 — Changelog

## 2026-12-17 — CoachHelm Ask option A, step 3: asking

```text
Design package: docs/clubhouse/coachhelm-ask (option A, BUILD step 3)
PR/commit:      agent/coachhelm-ask-3-asking
Contract IDs:   none new (the island's head keeps CTL-P013-056, CH-13860)
Actions:        none
Data impact:    none (the chips are the turn's own reads)
Held items:     OPEN-DECISIONS 1-15 stay with the owner
```

### Changed

- With `clubhouse_coachhelm_ask_v2` on, a live turn's work is no longer the
  deep green panel. A title line led by a turning ring says what it is doing
  now ("Comparing 3 distance bands"). The steps hang under it on a hairline
  rail: done ones with a green dot and their meta, the running one in ink with
  a ringed dot, later ones dim. Under them, the turn's reads are chips (name
  and window).
- Once every step is done and the words are coming, the line already says
  what the work came to ("Read 40 rounds"), its ring closed with a tick. After
  the turn it is the same work line with its time, and a tap opens the steps.
- Words are released no faster than 40 a second (MOTION, Words). Today's look
  keeps its reveal unchanged.
- Stop's square is drawn in paper on the ink fill, so it reads in dark mode.
- A small `AskLook` context carries the look from `Ask` to the turn.
- Preview: `?look=a&state=asking` and `&state=streaming`.

### Why

- BUILD.md step 3 of the owner's option A pick. With the flag off, nothing
  renders differently.

### Verification

- `island/__tests__/turn-island-a.test.tsx`, `ask-a-asking-thread.test.tsx`
  (the real thread, both looks) and `reveal.test.ts`.
- Chromium at 390 x 844, light and dark: asking and streaming, against today.
  WebKit is not installed in this environment and was not run.
