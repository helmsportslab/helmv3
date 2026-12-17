# Section menu and pushed screens: no flash

Owner's iPhone recordings, 17 Dec 2026.

- `shell/SectionMenu.tsx`: choosing a section navigates on the tap and the menu
  stays up until the new address commits (the provider already closes it on a
  route change), so the old page never slides back in. The new page arrives
  marked drawn-back and grows into place as the menu closes. If the address has
  not moved after 5 s the menu closes.
- `shell/PhoneScreen.tsx`: a pushed screen's slide, and the page beneath drawing
  back, wait for the screen's content and one painted frame, so it never slides
  in blank with the content popping in after.
- A phone section switch now crossfades. Shared pieces:
  `docs/clubhouse/changes/2026-12-17-transition-flashes.md`.
