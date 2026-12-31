---
title: P014 the new look, a stage for each prospect, and search by number
---

## 2026-12-30 — The new look, and each prospect's stage on its own

```text
Design package: screen refresh (docs/clubhouse/SCREEN-RECIPE.md)
PR/commit:      claude/screen-refresh-recruiting
Contract IDs:   CH-14003, CH-14401, CH-14601, CH-14802, CH-14909 (changed)
Actions:        ACT-P014-MOVE-STAGE
Data impact:    none; the same saves through the same server actions
Held items:     none
```

### Fixed

- A second prospect's stage was dropped while another one was saving. Each
  prospect now saves by itself.
- An old Try again could put its stage over a newer one. It now checks first,
  and says which stage the prospect is in.
- A search of seven or more digits looked at the phone alone, and a leading 1
  stopped a match. It now finds dates and numbers in notes too.

### Changed

- The page uses the shared head, cards, dialogs, empty and failed states. The
  layout is the same.
- The chosen stage and the open row have a ring as well as a tint.
- A late next step says "Overdue:" in words, not by color alone.
- A long email wraps and reads in full.
- The loading page draws the real title, stages and table heads, at the same
  heights as the finished page.
- With no match, the iPhone no longer points to a panel it does not have.

### Verification

- `screens/recruiting/__tests__/stage-moves.test.tsx`, `search-numbers.test.ts`
  and `new-look.test.tsx`; the first two failed before the fixes.
