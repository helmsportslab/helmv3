# P004 — Changelog

## 2026-12-11 — Season rounds can be scoped to one team (Ask digests)

```text
Design package: CoachHelm Ask digests
PR/commit: agent/ask-digest
Contract IDs: none
Actions: none
Data impact: none
Held items: none
```

### Changed

- `loadSeasonRounds` and `loadSgRounds` take an optional `teamId`: the
  team's rounds and rounds with no team. Stats leaves it out and reads with the
  session as before (RLS scopes it), so nothing on this page changed. The Ask
  digest cron reads with the service role and passes it, so a player's rounds
  for another team never enter this team's figures.
