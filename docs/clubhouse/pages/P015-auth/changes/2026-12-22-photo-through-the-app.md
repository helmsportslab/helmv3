# P015 — Changelog

## 2026-12-22 — The photo picked in sign-up is read through the app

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

- The photo step, the review rows and the member card draw the photo from
  `/api/golf/photo`, which needs a sign-in, in place of the open address
  storage gives. What is saved is unchanged.


### Verification

- `src/lib/golf/__tests__/photo-address.test.ts`.
