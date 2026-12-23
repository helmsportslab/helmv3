# P015 — Changelog

## 2026-12-23 — Sign in's panel is Liquid Glass over the course

```text
Design package: none (owner request: "Can you make that Liquid Glass?")
PR/commit:      see git log (claude/focused-galileo-u93n3n)
Contract IDs:   CH-15804
Actions:        none
Data impact:    none
Held items:     Safari and a phone in the hand (no WebKit where it was built)
```

### Changed

- **Desktop.** The course fills the frame and the panel floats on it, 24px in,
  as one pane of the Liquid Glass Ask's message bar brought (`--ch-lg-*`), with
  a body under it (`--ch-au-pane`) because a whole form is read through it. The
  green seam is gone from sign in, and on signing in only the pane slides away.
- **Phone.** The sheet is the same glass. The course's shade runs on under it,
  so its two round corners are not bare.
- **After dark, light theme.** The pane holds more ivory; clearer glass went a
  flat grey over the night sky.
- The pin's red flag comes in as the pane leaves. Behind the glass it was a red
  smudge beside the Password label.
- The product line at the foot takes the second ink, for contrast.
- The boxes and the key stay solid (no glass on glass). Gate screens, sign up
  and join keep their paper.
- Reduce Transparency, Increase Contrast and a browser without backdrop filters
  get a solid panel.
- The app gets this CSS glass too, not Apple's own (`NativeGlass`).

### Verification

- `sign-in-glass.test.ts`, `glass-recipe.test.ts`; Chromium at 1440, 900 and
  402 px, day and night, light and dark. Text contrast measured against the
  drawn pixels is 4.5:1 or better; the logo's green word, at 28px, 3.9:1.
