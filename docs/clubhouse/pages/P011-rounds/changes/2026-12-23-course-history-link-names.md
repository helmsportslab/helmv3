# P011 — Changelog

## 2026-12-23 — Course history links say the words they show

```text
Design package: none (the "Clubhouse UI check" on main)
PR/commit:      see the PR that carries it
Contract IDs:   CTL-P011-019, CTL-P011-030
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- A figure that opens its round (Best, Last time) and a hole's past scores had
  a spoken name written apart from the words on them, and the two didn't match.
  They are now named by the words they show, so voice control finds them.
  Nothing looks different.

### Verified

- `src/clubhouse/screens/rounds/__tests__/course-page.test.tsx` and
  `src/clubhouse/screens/rounds/__tests__/hole-map.test.tsx`.
