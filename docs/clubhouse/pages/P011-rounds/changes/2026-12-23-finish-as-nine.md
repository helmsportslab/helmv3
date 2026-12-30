# P011 — Changelog

## 2026-12-23 — Rounds: finish an 18-hole round as the nine you played

```text
Design package: none (root cause RND-C17)
PR/commit:      #3211
Contract IDs:   CH-11524 (new, 111125); CH-11506 (what it says)
Actions:        CTL-P011-206 (Finish as nine holes), CTL-P011-207 (Not yet), CTL-P011-208 (Post nine holes), all new
Data impact:    no database change. A submit may carry `finishAsNine`, and an 18-hole round is then posted as nine
Held items:     none
```

### Changed

- A player who stops after nine of 18 can post them. Exit offers Finish as nine
  holes with the score once holes 1 to 9 or holes 10 to 18 are all scored, and
  asks first, naming any other hole that won't be posted.
- The server takes nine holes of an 18-hole round only when the player chose
  that. A qualifier round never can: Exit does not offer it and the server
  refuses it.
- Nor can a round linked to a tournament, whose event would count the nine as
  the player's whole round. Exit does not offer it, and the server refuses it,
  also when it can't tell.
- With no signal the nine is not sent later by itself. The phone keeps all 18
  holes as they are, Try again sends the nine, and Go back keeps playing.
- Nine holes across the turn (5 to 13) are not offered.

### Verification

- `finish-as-nine`, `use-new-round-session.unsent`,
  `use-continue-round-session.preservation`,
  `golf-round-submit-finish-as-nine`, `round-entry-continue`,
  `round-prompts-routes`.
