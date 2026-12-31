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

- **Page color.** Every gate and setup panel is painted like Home, by day and by
  night. The ivory gradient and the grain are gone. The sign-in glass and the
  course stay.
- **Cards.** Class year, division, team, handicap, the matched team, the request
  summary and the list after setup are Home's card: same corner, surface and
  shadow. A chosen tile stays green.
- **Titles.** One title ink. Desktop titles are 34, a phone question is 28 and a
  phone's finished step 34. The gaps that the shared reset had been removing are
  back.
- **Waiting.** A check shows the shape of what usually follows, with one line of
  words and no spinner. Sign up and setup, which open in another room, wait with
  the line alone.
- **Small and large.** Tiles go two or one to a row on a 320 phone or at a large
  Text Size. The team card, the password rules and the hints grow with Text
  Size.
  Privacy and Terms are 44 tall on the phone's sign in.
- **Night.** The step rail's current step uses the app's chosen segment. The
  welcome's keyboard hint sits on its own paper.
- **Motion.** Questions, the progress rail, keys and hovers use the app's times.
- **Photos.** A large or iPhone photo is made to fit instead of refused, also
  when the phone gives it no file type. Skip works while a photo uploads, an
  upload that never answers ends after a minute, and the same photo can be
  picked again.
- **While a photo uploads.** The circle says Uploading in place of its prompt. A
  player replacing a photo can keep the one they have, a coach can cancel, and a
  photo that lands late is never added. None is taken while the profile saves.
- **Finished step.** It draws on the server too.
- **Loading.** The card that is coming has its own rows, so nothing moves when
  it
  arrives.

### Verification

- `photo-any-size.test.ts`, `onboard.test.tsx`, `onboard-logic.test.ts`,
  `auth-reset.test.tsx`, `hairlines.test.ts` (its record for `auth.css` is
  lower by one).
