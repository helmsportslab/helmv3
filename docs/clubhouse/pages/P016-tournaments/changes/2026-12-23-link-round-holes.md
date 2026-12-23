# Changelog

## 2026-12-23 — A linked round has to be as long as the event's rounds

```text
Design package: none (found while reviewing the "post 18 as nine" fix for Rounds)
PR/commit: agent/tournament-short-links
Contract IDs: CH-16038 (one more refusal in the server's words)
Actions: linkTournamentRound
Data impact: none
Held items: none
```

### Changed

- **Linking.** A round of nine holes can't be linked to an event that plays 18,
  or an 18 to a nine-hole event. The coach reads "That round doesn’t have the
  same number of holes as this event, so its score can’t count here." A round
  whose length was never recorded links as before.
- **Rounds to link.** A round of another length is no longer matched to the
  event, and a round that isn't an 18 says how many holes it has.
- **Scores.** A link that already joins two lengths brings no total: the
  player's round reads "9 holes, not counted", and the team's score is made from
  the other cards. A total the coach typed still counts.
- An open card counts once it holds every hole the event plays.
- **Live round.** Such a round no longer reads as a player who is through 9 for
  good: its lane says "9 holes, not counted" and the team's live score is made
  from the others.
