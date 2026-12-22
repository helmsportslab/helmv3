# Changelog

## 2026-12-22 — Up next reads at night

```text
Design package: RD-009 audit, issue I-1
PR/commit:      local branch, not pushed
Contract IDs:   none
Actions:        none
Data impact:    none (styles only)
Held items:     none
```

### Changed

- In dark mode the Up next card and the ring around its faces take
  `--ch-feature-bg`, the deep green, for coach and player. They took
  `--ch-forest-800`, an ink that turns pale at night, so the ivory text sat
  at 1.1:1; it is now 6.4:1 or better. Same two lines as PR #3110.
- At night the next practice block in Today's plan and today in This week
  fill with `--ch-accent` in place of the night's pale green 500: 2.1:1
  before, 5.2:1 now.
- Light mode is unchanged. `dark-ink-guard.test.ts` holds both.
