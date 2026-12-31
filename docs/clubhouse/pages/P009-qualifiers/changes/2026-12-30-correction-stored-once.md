# P009 — Changelog

## 2026-12-30 — A retried correction is stored once and told once

```text
Design package: none (a fix)
PR/commit:      branch claude/correction-stored-once-1798673994
Contract IDs:   words added to CH-09013
Actions:        correctQualifierScore
Data impact:    none; no database change
Held items:     none
```

### Changed

- **A correction sent again isn't stored twice.** When a correction was saved but
  its answer was lost, trying again stored it a second time and told the player
  again. The repeat is now recognised, answered as saved, and the player is told
  only if there is no bell notice for it yet.
- **The notice no longer claims nothing changed** when no answer came back. It
  says the change may have saved, and to try again to be sure.
- **"Check it, then save" stays with the same kind of change.** It no longer shows
  after the coach has switched from a score to Withdrew or Disqualified.
