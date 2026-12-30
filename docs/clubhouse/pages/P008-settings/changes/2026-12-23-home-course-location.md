# P008 — Changelog

## 2026-12-23 — Home course location works where it can

```text
Design package: none (root cause APP-C20)
PR/commit:      see git log (agent/app-store-majors)
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     asking for location inside the app needs a native piece
```

### Changed

- In the iPhone app, Settings, Golf no longer shows the location buttons, which
  could only fail there. It says to set the course in a browser, while you're
  at the course. Renaming and clearing a saved course still work in the app.
- A course location that doesn't load says so with Try again. It used to vanish
  from the page.
- A set course shows its name instead of map coordinates.
- The words say what the location does: sunset times match your home course.

### Verification

- `src/clubhouse/__tests__/course-location.test.tsx`.
