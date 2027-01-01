# P003 — Changelog

## 2027-01-01 — More detail and brass

- Coach: Best in each part of the game under the list, where the strokes go,
  the scoring trend with its average and low, recent rounds and what is open on
  the player panel and the iPhone profile.
- Player: the season card on desktop too, with classmates, and their own row
  marked. Nothing of a teammate's scores, and no rank.
- Brass marks the best of a set, the reader's own row, key figures on green,
  icon seats, the chosen filter or sort, and the team code. All of it is the
  shared brass (`styles/brass.css`, `ui/Brass.tsx`); the season card leads in
  the shared frame.
- Coach: a player's average says how far it is from the team's.
- Fixed: Open full profile cut off on desktop, a third line of names on Join
  requests, names cut short at 320 px, and a season that didn't load reading
  as 0 rounds. Layout is unchanged.
