# P010 — Changelog

## 2026-12-24 — The six workspaces' own contents (RD-003 PR 3)

```text
Design package: RD-003 Build Doc, "Workspaces" (option C, Score slips)
PR/commit:      agent/team-hub-part3
Contract IDs:   none
Actions:        none; every create, edit and reply keeps today's sheet and write
Data impact:    none
Held items:     none
```

### Changed

- Recent rounds, This week, Announcements, Travel, Tasks and Documents draw the
  Build Doc's layouts in the workspace instead of the old tab bodies.
- Travel shows the boarding pass, the trip's facts, who travels as name chips and
  later trips with their days to go. Edit and Delete sit behind the pass's ⋯.
- Documents is a grid of drawn pages; the whole body takes a dropped file, and
  Add files sits in the workspace head.
- The pass and Travel say "Left", "Played" and "Stayed" once a trip has started
  or finished, name who can't go, and show the ride's own icon.
- The newer work already on main keeps working inside these layouts: the upload
  sheet, a file's Rename, Replace, Move and sharing, hotel links, the day by
  day, earlier posts that open, "From last season" and the alert that opens its
  post. A file under its page leaves its type out, since the page says it.
- At a large text size the pass's Leaves and Plays stack, the faces grow with
  their initials, and the score marks stay round. The board's pass tile takes the
  same three fixes.
- The empty Tasks, Announcements and Documents workspaces say the same line as
  their tiles.

### Not as drawn

- A coach's reply meter keeps "N not accepted" and "All accepted" instead of the
  design's "4 of 6 going" (owner's wording rule, 3 Dec 2026).
- Earlier posts are ruled by a hairline, not the design's thick left rule.

### Verification

- The hub test files under `src/clubhouse/screens/hub/__tests__/` and
  `src/clubhouse/__tests__/hub*.test.tsx`, `wiring-p010-hub.test.tsx`.
- WebKit screenshots of the preview routes at 390x844 and 1440x900: full, empty,
  failed, long, player, dark and largest text.
