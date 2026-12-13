# Clubhouse cross-page changes

## 2026-12-12 — Section menu tokens, the menu badge tone and its motion exceptions

```text
Design package: docs/clubhouse/section-menu (PR #2980)
PR/commit:      agent/clubhouse-section-menu
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- `styles/tokens.css`: the `--ch-menu-*` set, light and dark, each colour with its
  WCAG ratio. The panel closes on `--ch-ease-out` (MOTION.md named the retiring
  `--ch-ease-io`).
- `ui/Badge.tsx`, `styles/ui.css`: a `menu` tone (round, solid forest, tabular).
- `styles/section-menu.css`: new shell stylesheet, shared like `shell.css`
  (`scripts/clubhouse/css-owners.mjs`).
- `lib/motion.ts`: `CH_SECTION_MENU`, the named exceptions Nick kept on
  2026-12-12: the menu's card cascade and its figures rising on open.
  `scripts/clubhouse/check.mjs` allows the count-up in `shell/SectionMenu.tsx`
  alone.

### Why

- The section menu (P001) needs them; no other surface changes.

### Verification

- `npm run clubhouse:check`.
