# P016 — Changelog

## 2026-12-12 — Event desk: the head is one meta line with one state chip

```text
Design package: none (issue #2928)
PR/commit: agent/ch-golf-entry
Contract IDs: none
Actions: none
Data impact: none
Held items: #2927 (one shared status chip) is held; the existing TourChip and TrustChip are kept
```

### Changed

- `EventDesk.tsx`: the five pills under the event name (holes and format,
  "n count m each round", the event state, the trust state, shot-data
  coverage) are one meta line, "54 holes · stroke play · 6 count 5", with one
  state chip at its end: the published state (Final, Official, Suspended) once
  there is one, otherwise the event's own state (Needs closing, Live, Today,
  Upcoming, Completed). On the phone it sits as the intro's one line.
- Shot-data coverage ("17 of 18 scorecards with shot data") moved to the Holes
  tab's section meta, amber while cards are missing their shots.
- Who counted keeps its own sentence; the head uses the short form, so the
  counting rule is said once in the head.

### Why

- DESIGN_LANGUAGE law 1 and law 4: a head is a title, one context line and the
  actions; one state chip is enough. On the phone the pills wrapped to three
  rows between the title and the tabs.

### Verification

- `desk-head.test.tsx` (new) and `needs-closing.test.tsx`; before and after
  pictures of `/clubhouse-preview/tournament-desk?event=e32` and
  `?state=live&event=e34` at phone 402 × 874 WebKit and desk 1440 × 900
  Chromium.
