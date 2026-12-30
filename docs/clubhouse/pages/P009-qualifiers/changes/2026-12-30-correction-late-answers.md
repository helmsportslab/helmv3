# P009 — Changelog

## 2026-12-30 — A failed or slow correction leaves the form alone

```text
Design package: none (a fix)
PR/commit:      branch claude/project-thread-a79aw9
Contract IDs:   words added to CH-09013
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- **Try again never sends old numbers.** After a failed save, Try again sent the
  numbers from that save even if the coach had changed them, then closed the
  sheet. It now sends nothing and says so once the form has changed, a newer save
  has gone out or the coach has left the page. The notice names the player.
- **A slow save leaves the next correction open.** When it landed it closed
  whatever correction was open and lost what was typed. The page still
  refreshes, and the sheet closes only if it still shows that change.
