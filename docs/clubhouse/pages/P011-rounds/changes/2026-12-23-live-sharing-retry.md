# P011 — Changelog

## 2026-12-23 — Start never sends a sharing level that was refused

```text
Design package: none (a fix)
PR/commit:      branch agent/coachhelm-numbers
Contract IDs:   CH-16660, CH-16664 (unchanged)
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- **Show this round live to.** When a change is refused, the field goes back to
  the level it had. Start pressed again in the moment before the screen went
  back could still send the refused level, so a round could be shown to the
  team after the player was told it wouldn't be. Start now uses the level the
  field went back to straight away.
