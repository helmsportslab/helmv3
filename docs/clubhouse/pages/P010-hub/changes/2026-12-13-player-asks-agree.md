# P010 — Changelog

## 2026-12-13 — Your queue offers every post the player still owes

```text
Design package: none (a fix; the player audit's iPhone shots on staging, 13 Dec 2026)
PR/commit:      agent/player-asks-agree
Contract IDs:   100101
Actions:        none
Data impact:    reads only: golf_announcements and golf_announcement_acknowledgements on the player's own client
Held items:     none
```

### Changed

- **Owed posts.** A player's posts come from the hub aggregate's announcements
  (`get_player_hub_announcements`: the newest five of the last 30 days), so a
  post still waiting on the player dropped out of Team Hub after a month. The
  demo player owed two July posts: Messages asked for both, Team Hub said
  "Nothing is asked of you" and Latest post had no post. `loadTeamHub` now adds
  every older post the player still owes (`data/owed-acks.ts`, the definition
  Home and Messages share) after the aggregate's posts (`withOwed`). The newest
  owed one is Latest post's, with its Got it; the rest are in Your queue
  (`queueOf` still leaves out the featured post, which shows its own Got it).
  A failed owed read fails the posts (CH-10206), never "Nothing is asked of you".
- **Design.** Unchanged (#2986).
- **Tests.** `__tests__/hub.test.tsx` (a July post is listed asking for Got it;
  a failed owed read fails the posts), `screens/hub/__tests__/hub-next.test.tsx`
  (every owed post has exactly one Got it on Home), `data/__tests__/owed-acks.test.ts`.

### Verification

- WebKit at 402 px on local dev against staging, the demo player: before, "Your
  queue: Nothing is asked of you"; after, Latest post is the July post with Got
  it, Your queue lists the other, and Posts carries 2. Shots in
  `~/helm-audit-runs/2026-12-13-player-asks/`.
- Not checked on a real iPhone.
