---
title: P015 Auth changelog, look refresh
---

## 2026-12-30 — Sign-in and first-time setup take the new look

```text
Design package: screen refresh, sign-in
PR/commit:      claude/screen-refresh-sign-in
Contract IDs:   CH-15013, CH-15290, CH-15430, CH-15620
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- **Page color.** Every sign-in and setup panel is the app's one page color, by
  day and by night. The ivory gradient and the grain are gone. The sign-in glass
  and the course stay.
- **Cards.** Class year, division, team, handicap, the matched team, the request
  summary and the list after setup are Home's card: same corner, surface and
  shadow. A chosen tile stays green.
- **Titles.** A desktop question is 34 and a finished step 40. The gaps under
  the small line and the title, which the shared reset had been removing, are
  back.
- **Waiting.** A link or session being checked shows the shape of the form that
  is coming, at the form's own heights, with one line of words and no spinner.
- **Motion.** Questions, the progress rail, keys and hovers use the app's times.
- **Photos.** A large or iPhone photo is made to fit instead of refused.

### Verification

- `photo-any-size.test.ts`, `onboard.test.tsx`, `onboard-logic.test.ts`,
  `auth-reset.test.tsx`, `hairlines.test.ts` (its record for `auth.css` is
  lower by one).
