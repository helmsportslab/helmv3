# Join dates

- **What changes:** every player on the roster gets a "Joined" month, and a player
  who joined this week is no longer listed as quiet since the season began.
- **Cause (REC-C27):** neither way onto a team saved the day, so the date was
  empty for 103 of 114 players on 2026-12-23.
- **Data impact:** one database change, held until it is approved:
  `supabase/migrations/20261223190000_golf_team_members_joined_at.sql`. No screen
  code changes. Home reads the same date, so its quiet players follow.
