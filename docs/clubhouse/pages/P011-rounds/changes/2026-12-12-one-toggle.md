# P011 — Changelog

## 2026-12-12 — Hole par is the one toggle; the tracking well is the toggle's well

```text
Design package: Clubhouse issues lane ch-design-system (#2918, #2919)
PR/commit: agent/ch-design-system
Contract IDs: none
Actions: none
Data impact: none
Held items: none
```

### Changed

- `setup/HoleConfig.tsx`: each hole's par (3 4 5 6) is `ui/Segmented`, not an
  ivory key in a linen well (#2918). `rounds-setup.css` drops `.ch-rsu-par`.
- `rounds-track.css`: the desk choice well is the toggle's well
  (`--ch-well-bg`, `--ch-well-shadow`), not a beige gradient; the chosen key is
  the toggle's chip in both themes and on the phone. The phone keeps its
  separate keys for a thumb on the course (owner, 18 Oct).

### Why

- DESIGN_LANGUAGE §9 and §10: one toggle look.

### Verification

- Round setup and tracking tests pass; pictures in the lane folder.
