# P010 — Changelog

## 2026-12-23 — Team Hub is a board of score slips (RD-003, PR 2 of 4)

The Team Hub redesign (option C, Score slips) replaces the tab well and its
Home with six tiles. Each tile is one object that opens a workspace: the old
tab bodies, plus Recent rounds and This week.

```text
Design package: RD-003 Build: Team hub (option C, Score slips)
PR/commit: claude/rd-003-team-hub-pr2
Contract IDs: none new
Actions: none new (every tile calls the writes the tabs already had)
Data impact: none (reads the PR 1 data)
Held items: none
```

### Changed

- The page is a board of six tiles: Recent rounds, the boarding pass (the next
  trip), This week, Tasks (To do for a player), Announcements (the urgency word
  when the newest post is high or urgent) and Documents. The 12-column desktop
  grid puts Recent rounds on the left, the pass and This week stacked on the
  right, then Tasks, Announcements and Documents four columns each. On a phone
  the first four are full width and the last two are half width.
- Pressing a tile opens its workspace: a native `<dialog>` panel (880px) on a
  desk, a full screen with a back bar on a phone. The address carries
  `?tab=` while one is open; `?tab=` deep-links straight in; the browser's
  Back, Esc, the scrim, Close and the phone's edge swipe all close it, and
  focus goes to the title on open and back to the tile on close.
- Recent rounds and This week are new workspaces (PR 3 gives them their full
  contents). This week holds the replies Home's queue held: a player's Accept
  and a coach's count of who has not accepted.
- The coach's top-bar plus is a Create menu: New announcement, Assign a task,
  Plan a trip, Add files. A coach's desktop head keeps New announcement.
- The route skeleton draws the six tiles.

### Removed

Home and everything only Home drew: the focal card, Waiting on, Your queue, the
next 7 days card, Updates and the latest post card, with the tab well, its
thumb and the tab swipe. Their facts moved: owed tasks to the Tasks tile's
meters, owed replies to This week, acknowledgements to the Announcements tile.
The Updates feed and Waiting on's drilldown have no replacement in the package.

### Motion

`CH_HUB_SLIPS` (`lib/motion.ts`) holds the package's numbers; MOTION.md
section 8 says them. The arrival and the workspace's open and back are Web
Animations on transform, opacity and clip-path; Reduce Motion is one 180 ms
crossfade; Animations off is the final frame.

### Verification

- Unit: `screens/hub/board/__tests__` (model, tiles, workspaces, motion).
- WebKit (Playwright) at 390x844 and 1440x900, coach and player: see the PR.
