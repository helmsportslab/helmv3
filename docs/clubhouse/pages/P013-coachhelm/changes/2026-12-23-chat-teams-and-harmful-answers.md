# CoachHelm — 2026-12-23 — Chats by team, and reporting a harmful answer

- **Saved chats keep their team (CH-C19).** A coach of two teams sees the list
  in one group per team. Opening a chat from the other team switches to that
  team first, with the team menu's own words. Chats from before this have no
  team and sit under Earlier. A coach of one team sees no change.
- **"Offensive or harmful" is a reason for a thumbs down (CH-C5).** It files a
  report in the same list as reported messages, with the answer's words, and
  the owners get the same alert. If the report can't be saved, the person is
  told it wasn't sent.

Both need the held file `20261223200000_coachhelm_harmful_answers_and_chat_team.sql`,
which only adds. Until it is applied, chats have no team and a harmful answer is
kept as a thumbs down with "The report wasn't sent".
