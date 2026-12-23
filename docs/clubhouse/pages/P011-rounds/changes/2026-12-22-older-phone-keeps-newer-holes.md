# P011 — Changelog

## 2026-12-22 — Rounds: an older phone never takes away newer holes

```text
Design package: none (root causes rounds-02 and rounds-10)
PR/commit:      claude/project-thread-kji3df
Contract IDs:   none
Actions:        none
Data impact:    migration 20261223060000 (held): a partial save that would take away a scored hole is refused, and one
                that leaves out the course, tee or qualifier keeps the saved ones. No saved round is changed.
Held items:     the migration, after the app that understands its answer is live; the rounds that already lost their
                tee are not repaired here
```

### Changed

- An older phone or tab can no longer replace a round that has more scored holes
  on the server. The save is refused, the phone says why, and its copy is kept.
- A save sent as the phone locks keeps the course, tee and qualifier.

### Verification

- `golf_partial_save_keeps_scored_holes` SQL test, `use-new-round-session.scored-holes.test`.
