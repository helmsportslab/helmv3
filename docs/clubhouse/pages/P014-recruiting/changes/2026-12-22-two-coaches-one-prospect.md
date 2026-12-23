# P014 — Changelog

## 2026-12-22 — Two coaches can edit one prospect

```text
Design package: none
PR/commit:      claude/project-thread-0u7ayp
Contract IDs:   140705 (CH-14918)
Actions:        none
Data impact:    `updateRecruit` takes what the fields held and refuses a clash; no
                schema change
Held items:     none
```

### Changed

- Save on an edit used to send all fourteen fields as they were when the form
  opened, so it put back every value another coach had changed since. It now
  sends only what this coach changed.
- When another coach changed the same field, nothing is saved. The form asks at
  its top, one line a field, with Use theirs and Keep mine, and holds what was
  typed until one is picked (CH-14918).
- Saving with nothing changed sends nothing.


### Verification

- `src/app/golf/actions/__tests__/recruiting-update-clash.test.ts`.
- `src/clubhouse/__tests__/recruiting.test.tsx` (CH-14918).
