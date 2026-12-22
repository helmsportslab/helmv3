# Changelog

## 2026-12-22 — Team Hub stays inside the page at large text

```text
Design package: RD-009 audit, issue I-3
PR/commit:      local branch, not pushed
Contract IDs:   none
Actions:        none
Data impact:    none (styles only)
Held items:     none
```

### Changed

- Team Hub's page and card stacks have one column that can be narrower than
  its longest line. At iPhone's large text sizes the cards had grown past the
  right edge (61px for a coach, 4px for a player) and cut their text off.
- Regular text and desktop are unchanged. `team-hub-width-css.test.ts` holds
  it.
