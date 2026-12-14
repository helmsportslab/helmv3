# Shared pieces — Changelog

## 2026-12-12 — Page-local shadow variables count as raw shadows

```text
Design package: Clubhouse issues lane ch-design-system (#2920)
PR/commit: agent/ch-design-system
Contract IDs: none
Actions: none
Data impact: none
Held items: replacing the hidden drops in quick chat, the plan sheet, Classes and the Stats panel (#2920 step 3-4, quick chat waits on #2944)
```

### Changed

- `config/stylelint.clubhouse.config.mjs`: `shadowIsToken` accepts only names
  defined in `tokens.css` or `auth-tokens.css`; a variable the same sheet
  defines passes only when what it holds passes.
- `scripts/clubhouse/css-quality.mjs`: the raw-shadow count reads the sheet's own
  variables, so `box-shadow: var(--ch-qc-shadow-11)` counts as the raw shadow
  it is. `config/clubhouse/css-ratchet.json` re-recorded once for the new rule
  (raw-shadow rose where variables hid shadows; every other count only fell).
- `ui.css`: the ink key and avatar contact shadows read tokens
  (`--ch-ink-key-elevation`, `--ch-avatar-contact`).

### Verification

- `node --test scripts/clubhouse/__tests__/css-quality.test.mjs`: new case for
  the variable route; `npm run clubhouse:css` 0 findings.
