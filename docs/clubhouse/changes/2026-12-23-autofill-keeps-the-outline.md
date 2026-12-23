# Clubhouse cross-page changes

## 2026-12-23 — An autofilled field keeps its outline

```text
Design package: none (owner report with a photo, 2026-12-23)
PR/commit:      see git log (claude/focused-galileo-u93n3n)
Contract IDs:   CH-15904
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- `base.css` holds one autofill rule for every Clubhouse field, and `tokens.css`
  one token for its cover (`--ch-input-autofill`). The cover no longer paints
  over the green outline, which now sits inside the box.

### Verification

- `input-box.test.ts`; Chromium with `:autofill` forced, light and dark.
