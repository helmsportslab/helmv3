# Shared pieces — 2026-12-13 — The section strip is retired

The section menu takes over its jobs.

- Owner, 13 Dec 2026: "No flags, just build it and replace what's in there." The
  section menu is the phone's one section switcher. `shell/SectionStrip.tsx` is
  deleted, and `SectionTrigger` (the bar title's chevron) and
  `useSectionGestures` (the bar's pull and sideways swipe) are gone from
  `shell/section-switch.tsx`, with the strip's travel and drag values. The
  switch keeps `shown`, `switching`, `arrived`, `choose` and the account
  sheet's state. `sectionTitle()` (focus to return to) now finds the menu
  button.
- `shell/SectionMenu.tsx` does what the strip did: another section ticks,
  shows as switching at once, closes the menu and navigates a frame later
  with Next's scroll off (F-0008, NA-3); the section already open scrolls to
  its top or pops its pushed screens (CH-1907); the menu keeps the sections
  warm at every width (`usePrefetchTabs`, `useIdleRowsAhead`, E-3); no link to
  the page on screen is prefetched (MAC-12), the Up next card included.
- New `lib/section-links.ts`: tiles and rows carry `data-ch-section`, and the
  menu's root lists every section of the role in `data-ch-roots`.
  `lib/nav-motion.ts` (section roots, `isSectionLink`) and
  `lib/section-scroll.ts` (kept section places) read them in place of
  `.ch-strip`.
- Tests: the strip's look and motion tests are deleted; navigation, warming,
  prefetch and retap are pinned against the menu
  (`shell/__tests__/section-menu-nav.test.tsx`, `warm-sections`,
  `link-prefetch`, `motion-physics`, `shell.test.tsx`).
