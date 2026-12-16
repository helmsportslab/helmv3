# P015 — Changelog

## 2026-12-16 — Auth: the password eye and its rules crossfade; the copy keys show "Copied"

```text
Design package: none (premium feel pass against docs/clubhouse/DESIGN_RULES.md, Article XX haptics and the motion doctrine)
PR/commit:      agent/premium-feel-1
Contract IDs:   none new
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- `screens/onboard/Steps.tsx`, `screens/auth/gate-fields.tsx`: the onboarding password eye and the sign-up rule checks crossfade between their two glyphs (`ui/IconSwap`, opacity over the quick beat) instead of swapping in place. Onboarding's rule check already ticked in (CH-15624) and is unchanged.
- `screens/onboard/CoachSteps.tsx`: Copy code and Copy invite link use the key's own done face (a check and "Copied", crossfaded, the key's width held), not an icon and label ternary. The live line beside them still says it; copying stays silent.

### Why

- Premium feel gap audit (16 Dec 2026): one haptic per moment, outcomes only after the server answers, a choice ticks only
  when it changes, and a state's icon moves instead of jumping.

### Verification

- `npm run check:changed`, `npm run clubhouse:check` and the screen's tests; Playwright WebKit at 402 px on the preview fixtures.
