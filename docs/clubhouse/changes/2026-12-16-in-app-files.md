# Shared pieces — 2026-12-16 — files and Print inside the iOS app

- `lib/in-app-files.ts` (new): the iOS app's web view has no download
  delegate and no print, so a blob `<a download>` and `window.print()` do
  nothing there, with no error. `chInApp()` / `useChInApp()` say whether this
  is the app (false on the server and while hydrating). `chShareFile` hands
  one file to the share sheet: `shared`, or `cancelled` when the person
  closes it; it throws `ChInAppShareUnavailable` when there is no sheet that
  takes the file, so no screen claims a file went out when it did not.
- `lib/csv.ts`: `saveCsv` in the app always uses the share sheet, on any
  screen width, and never falls back to a download (Export keys everywhere).
- App Review risk check, 16 Dec 2026.
