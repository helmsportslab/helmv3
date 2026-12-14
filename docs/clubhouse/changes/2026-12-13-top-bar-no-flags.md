# Shared pieces — 2026-12-13 — Top bar package on, with no flags

- `config/feature-flags.yml` and `src/lib/flags/registry.generated.ts`: back to
  no flags.
- `RailToggle`, `MenuButton` and `TeamSwitch` lost their variant props
  (`bar`, `glyph`, `brand`): each draws only the top bar package's look.
- `styles/shell.css` and `styles/command.css`: the popover, seam circle, team
  mark, Team group switch and palette rules were removed; the CSS ratchet
  record was lowered to match.
- `ChTopBarFlags` and `ChShellData.topBar` were removed.
