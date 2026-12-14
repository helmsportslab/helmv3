# CoachHelm — Changelog

## 2026-12-11 — Player Ask: reply to an event and acknowledge an announcement

```text
Design package: CoachHelm Ask player actions (owner, 11 Dec 2026)
PR/commit: agent/ask-player-actions
Contract IDs: none
Actions: none (the cards' Confirm, Undo and Not now keys are the existing ones)
Data impact: golf_coachhelm_action_runs gains a player owner (migration 20261211130000)
Held items: 20261211130000_coachhelm_action_runs_player_owner (HELD.md); until applied the player is told actions are not available yet
```

### Added

- Two player cards in the Ask (`cards/bodies-player.tsx`, catalog rows in
  `cards/catalog.ts`): Your reply (the event, when, the reply and what it was,
  when replies close, who sees it) and Acknowledge (the announcement and when it
  was posted). Each says who sees the answer and what Undo does: a reply can be
  changed in Calendar until replies close; an acknowledgement cannot be taken
  back after the window.
- Preview fixtures for both, so they show on `/clubhouse-preview`.
