# Shared pieces — 2026-12-22 — no team, "right now"

```text
Design package: none
PR/commit:      claude/project-thread-0u7ayp
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- `ui/NoTeam.tsx` takes `before`: a person who has been on a team reads "You
  aren’t on a team right now", never "yet". Roster is the first to use it; the
  other screens read as they did.


### Verification

- `src/clubhouse/__tests__/roster-player.test.tsx` (CH-3308).
