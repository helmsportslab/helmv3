# P009 — Changelog

## 2026-12-23 — The qualifier form lists players by their saved last name

```text
Design package: none (the merge of the people drafts, #3187)
PR/commit:      claude/youthful-pasteur-u8jaek
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- New and edit qualifier forms sort players by the last name on their record,
  the order Roster uses, so a two-word last name files where it does there.

### Verification

- `npm run typecheck`; the change came with #3187 and its own tests.
