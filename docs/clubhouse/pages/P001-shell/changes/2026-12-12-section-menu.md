# P001 — Changelog

## 2026-12-12 — The phone section menu, behind a flag that is off

```text
Design package: docs/clubhouse/section-menu (PR #2980), prototype version 1797119087-eaf6
PR/commit:      agent/clubhouse-section-menu
Contract IDs:   CTL-P001-059 to CTL-P001-063 (058, the panel, retired before landing)
Actions:        none
Data impact:    none (no new reads; the loader reads one flag)
Held items:     the flag stays off until Nick says otherwise
```

### Changed

- `shell/menu-data.ts`: SPEC 2 to 4 as pure functions: the Up next card, the
  four tiles per role and their fallbacks, the rows with waiting rows lifted out
  of More, badge text, the countdown and the button's dot.
- `shell/section-menu-state.tsx`, `shell/SectionMenu.tsx`,
  `shell/MenuButton.tsx`, `shell/CoachHelmGlyph.tsx`: the panel under the phone
  top bar, the menu button in the bar's left slot, swipe to close, a tap on the
  panel's ground to close, focus in and back, Escape, the page drawn back. With
  the menu on, pulling the bar down opens it (OPEN-DECISIONS 3: the strip's
  pull, now the menu's). `ClubhouseFrame` mounts it beside the strip; `TopBar`
  shows the button and a plain title when the menu is on.
- `data/shell.ts`: `ChShellData.sectionMenu`, `on` from `clubhouse_section_menu`
  (off in production, preview and development). The preview's `&menu=1` turns it
  on with the prototype's sample reads (`preview/fixtures.ts`).

### Why

- Build order steps 1 to 3 of `docs/clubhouse/section-menu/PLACEMENT.md`: the
  menu built and checkable behind a flag, the strip still the phone's switcher.

### Verification

- `shell/__tests__/menu-data.test.ts`; `ui/__tests__/DigitRoll.test.tsx` names
  the menu's tile figures as DigitRoll's newest importer, with
  `DESIGN_RULES.md`.
- Playwright WebKit at 390 and 1440, light and dark, coach and player, beside
  the prototype (evidence in the PR).
