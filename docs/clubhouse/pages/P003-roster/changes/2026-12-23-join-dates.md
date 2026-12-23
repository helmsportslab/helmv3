# P003 — Changelog

## 2026-12-23 — Every player gets a join date

```text
Design package: none
PR/commit:      agent/roster-join-dates
Contract IDs:   none
Actions:        none
Data impact:    golf_team_members.joined_at gets a default and old rows are filled
Held items:     supabase/migrations/20261223190000_golf_team_members_joined_at.sql
```

- The roster shows the month a player joined, and a player who joined this week
  is no longer listed as quiet since the season began. Home reads the same date.
- Neither way onto a team saved the day: 103 of 114 players had none on
  2026-12-23 (REC-C27). No screen code changes.
