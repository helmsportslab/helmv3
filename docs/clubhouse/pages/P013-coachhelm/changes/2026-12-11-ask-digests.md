# CoachHelm — Changelog

## 2026-12-11 — Ask: post-event digests at the top of the home

```text
Design package: CoachHelm Ask digests
  (owner, 11 Dec 2026: "answers that come to you")
PR/commit: agent/ask-digest
Contract IDs: none
Actions: CTL-P013-311 (a digest line: fills the message box)
Data impact: new table golf_coachhelm_ask_digests (held migration
  20261211150000); nothing reads it until it is applied
Held items: 20261211150000_golf_coachhelm_ask_digests.sql (HELD.md)
```

### Added

- A digest card at the top of Ask's home, coach only (`chat/DigestCard.tsx`,
  drawn by `AskHomeV2`). After a tournament or a qualifier finishes, the
  hourly `coachhelm-ask-digest` cron writes each coach on the staff a digest of
  two to six lines: who played above or below their own season, the biggest
  strokes-gained swing, the round of the event, the swing hole, the team, and
  for a qualifier the squad still to confirm and who just missed a place.
- Each line puts a question about its player or topic in the message box and
  focuses it (`ch-ask-fill`). It never sends: the coach can edit it first.
- The card shows the newest digest, for the team in view, whose event finished
  in the last 7 days. No digest, the table not set up yet, or a failed read: no
  card, and the rest of the home is unchanged. Digests older than 30 days are
  deleted by the cron.
- Preview states `?state=digest` and `?state=digestqualifier` on the Ask
  preview screen.

### Rules

- The figures come from the screens' own loaders (Tournaments desk, Qualifiers
  board, Stats' figure calculation). The model only words the lines; a line
  whose wording drops, changes or adds a figure keeps the template's words.
- A player is compared with their own season and the team only. No division,
  level, conference or high-school figure, ever. The season is this team's
  rounds (and rounds with no team), never another team's: the cron reads with
  the service role, so `loadSgRounds` is given the team (`teamId`); the screens
  leave it out and read as before.
- Overlapping cron runs send a digest to the model once and push it once: the
  row is claimed with a conditional update before either happens.
- Push is off until the owner turns it on per team
  (`golf_team_coachhelm_settings.preferences.ask_digest_push = true`); then it
  goes through the CoachHelm push setting and quiet mode. The push names the
  event and a count, never a player or a figure. Nothing goes to players.
