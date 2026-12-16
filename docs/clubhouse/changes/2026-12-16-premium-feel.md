# Shared pieces — 2026-12-16 — premium feel: turning chevrons, icon crossfades, done faces everywhere

- `ui/Button.tsx`: a ChevronDown on a key with a menu or `aria.expanded` is marked `.ch-chev` and turns a half turn while
  open (`styles/controls.css`, transform over the base beat on the iOS curve; Reduce Motion lands it at once, Animations off
  zeroes the beat).
- `ui/IconSwap.tsx` (new): two glyphs in one cell crossfading on opacity over the quick beat, for an icon that names a state.
- `styles/ui.css`: the Button done face's rules moved here from `controls.css`, with `.ch-iconswap`, so they work in the
  sign-in and onboarding frames, which load `ui.css` and not `controls.css`.
- `styles/controls.css`: `.ch-chev` and `.ch-dt__arrow` turn rules.
- `lib/haptic-prepare.ts`: `prepareSelect`, a choice's pointer-down prepare.
- `ui/Toast.tsx`: `ShowToast` is exported (a typed helper in Practice).
