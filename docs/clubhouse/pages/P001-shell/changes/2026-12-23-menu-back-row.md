# P001 Shell changes

## 2026-12-23 — A page can put its way back at the top of the section menu

```text
Design package: RD-010 Build Doc, "CoachHelm Ask, 2 Centered, Daylight"
PR/commit:      claude/confident-pasteur-au42e1
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- `shell/section-menu-state.tsx`: `useSectionMenuBack(label, onBack)` registers a
  page's own way back for as long as the page is up.
- `shell/SectionMenu.tsx`: that entry is the menu's first row (CTL-P001-102) and
  takes focus when the menu opens. Pages that register nothing are unchanged.

### Why

- The phone's Ask shows the menu button where its back arrow was. Ask lives at
  the CoachHelm page's address, so the CoachHelm tile cannot leave it.

### Verification

- `shell` and `coachhelm` tests in the Clubhouse suite.
