# P015 — Changelog

## 2026-12-23 — Sign in's panel is glass over the course

```text
Design package: none (owner request, 2026-12-23: "Can you make that Liquid Glass?")
PR/commit:      see git log (claude/focused-galileo-u93n3n)
Contract IDs:   CH-15804
Actions:        none
Data impact:    none
Held items:     Safari and a phone in the hand (no WebKit in the build container)
```

### Changed

- **Desktop.** The course fills the frame and the panel floats on it, 24px in,
  as one pane of the house glass (`--ch-glass-bg`, `--ch-glass-filter`,
  `--ch-glass-specular`). The green seam is gone from sign in, and on signing in
  only the pane slides away; the course no longer has to.
- **Phone.** The sheet is the same glass. The course's shade runs on under it,
  so its two round corners are not bare.
- **After dark, light theme.** The pane holds more ivory; at the house fill it
  went flat grey over the night sky.
- The product line at the foot takes the second ink; the third read 4.03:1 on
  the dark phone sheet.
- The boxes and the key stay solid (no glass on glass). Gate screens, sign up
  and join keep their paper.
- Reduce Transparency, Increase Contrast and a browser without backdrop filters
  get a solid panel.
- Replaces, for sign in only, the earlier pass that took the auth backdrop blur
  away.

### Verification

- `sign-in-glass.test.ts`; Chromium at 1440, 900 and 402 px, day and night,
  light and dark. Text on the glass measured against the drawn pixels: 4.86:1 or
  better, the logo's green word 4.1:1 at 28px.
