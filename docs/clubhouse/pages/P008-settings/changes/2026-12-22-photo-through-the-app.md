# P008 — Changelog

## 2026-12-22 — Your photo is read through the app

```text
Design package: none
PR/commit:      claude/project-thread-0u7ayp
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     the storage rule itself waits for its migration
                (`20261223140000_golf_photos_need_a_sign_in.sql`)
```

### Changed

- The profile photo is drawn from `/api/golf/photo`, which needs a sign-in, in
  place of the open address storage gives. What is saved is unchanged, and so
  is how it looks.


### Verification

- `src/clubhouse/__tests__/settings.test.tsx` ("a photo is read through the
  app").
- `src/app/api/golf/photo/[owner]/[file]/__tests__/route.test.ts`.
