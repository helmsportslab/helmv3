# P011 — Changelog

## 2026-12-23 — A lost connection never shares a round

```text
Design package: none (two fixes)
PR/commit:      PR #3246
Contract IDs:   CH-16660, CH-16664 (unchanged)
Actions:        setNextLiveShare, setLivePrefs (both already in the app)
Data impact:    the player's own practice default can be put back
Held items:     none
```

### Changed

- **Not live, picked while the connection drops.** The field showed Not live,
  but the change never reached the database, and Start didn't send it again. A
  player whose default is Coaches and team would have started a round the team
  could see. Start now sends the level first, and stops with a message if it
  can't.
- **Use this for future practice rounds.** Picking a level turns this on and
  saves that level as the default. Switching it off left the new default in
  place. It now puts back the default the player had when setup opened. If that
  fails, the switch goes back on and the field says so.

### Verification

- `LiveShareField.test.tsx`: five new tests, which fail without the change. Not
  seen in a browser or on an iPhone.
