# P015 — Changelog

## 2026-12-23 — An autofilled box keeps its outline; "Your session ended" is said once

```text
Design package: none (owner report with a photo, 2026-12-23)
PR/commit:      see git log (claude/focused-galileo-u93n3n)
Contract IDs:   CH-15904
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- **Outline.** The green boxes of 2026-12-22 draw their edge inside the box, and the autofill cover painted over it: only
  the four corners were left. The cover stops short of the edge and is the box's own green. One rule in `base.css` serves
  sign in, the join steps, Settings and the shared field, in light and dark.
- **Notice.** `?message=` leaves the address once read, so a refresh or a restored tab no longer says a session ended.
- **Idle sign-out in an open tab** ends this browser's session only (it ended every device's) and brings the person back
  to the page they were on, as the middleware already did.

### Verification

- `input-box.test.ts`, `auth.test.tsx`, `session-activity.test.ts`; Chromium with `:autofill` forced, light and dark, desktop
  and 402 px. WebKit is not installed in the build container, so Safari was not checked.
