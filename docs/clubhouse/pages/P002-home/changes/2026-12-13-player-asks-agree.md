# P002 — Changelog

## 2026-12-13 — What a player owes reads the same on Home, Team Hub and Messages

```text
Design package: none (a fix; the player audit's iPhone shots on staging, 13 Dec 2026)
PR/commit:      agent/player-asks-agree
Contract IDs:   20412, 20803
Actions:        none
Data impact:    reads only: golf_announcements and golf_announcement_acknowledgements on the player's own client, in place of get_player_hub_announcements
Held items:     none
```

### Changed

- **The posts to acknowledge.** "From your coach" counted them from Team Hub's
  announcements function, which lists the newest five posts of the last 30
  days. A post still waiting on the player fell off Home after a month while
  Messages kept asking for it. The demo player owed two July posts: Messages
  said "2 need your acknowledgement", Home said nothing. They are now read by
  `data/owed-acks.ts` (every published post addressed to the player that asks
  for an acknowledgement they haven't given, never a test post), the one
  definition Team Hub's queue uses too.
- **The first run.** A player with no round and nothing on the calendar got the
  first-run page, which has no "From your coach", even when the coach was
  waiting on them. Now the first run also needs nothing waiting: a player who
  owes a reply, a post or a task gets the loaded page, "From your coach" above
  the welcome card (`isPlayerFirstRun`, 20412).
- **Tests.** `__tests__/player-asks.test.ts` (a post owed since July counts; the
  new reads, their filters and failures), `__tests__/player-home.test.tsx`
  (CH-2312 with asks waiting; 20803's list of tables read), and
  `data/__tests__/owed-acks.test.ts`.

### Verification

- WebKit at 402 px on local dev against staging, the demo player: before, Home
  showed the bare welcome; after, "From your coach" lists both posts with Got
  it, the welcome under it. Shots in `~/helm-audit-runs/2026-12-13-player-asks/`.
- Not checked on a real iPhone.
