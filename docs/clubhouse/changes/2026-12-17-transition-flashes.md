# Shared pieces — 2026-12-17 — phone transitions no longer flash

From the owner's iPhone screen recordings: the new screen is drawn before the
old one moves, then they slide or fade.

- `lib/nav-motion.ts`: a phone section switch now crossfades
  (`chNavCrossfades`), the old page held until the new page or its skeleton is
  drawn. New `chSwitchTo(go)` marks a sideways switch inside a page (Practice's
  tabs): old page held, then a crossfade at any width; nothing slides. A desktop
  sidebar item still swaps at once. Animations off swaps at once.
- `ui/ListPresence.tsx`: a row a cut (a filter or search change) takes away
  leaves the layout at once (`display: none`) instead of standing a frame at
  opacity 0, so an empty-state card below no longer sits low and then jumps up,
  and two card labels no longer overlap (Messages filters).
