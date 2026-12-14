# P001 — Changelog

## 2026-12-13 — Top bar part D: glass Bell (on, no flag)

On for everyone, with no flag (owner, 2026-12-13: "Turn them on. There should
be no flags"; see 2026-12-13-top-bar-no-flags).
It replaces the desktop list popover and its filter (CH-1303 retired); the
phone's sheet is unchanged.

```text
Design package: docs/clubhouse/top-bar (SPEC 4 and 5, frames b-focus, b-focus-dark, b-more, b-list, b-list-dark, b-done, b-loading, b-empty)
PR/commit: agent/clubhouse-topbar-d
Contract IDs: CTL-P001-010 (the Bell), CTL-P001-088 (the glass scrim), CTL-P001-089 (the glass Bell copy)
Actions: none new (the existing mark read, mark all read and open)
Data impact: none; no new reads, no new kinds, no migration (the held bell migration stays held)
Held items: 20261212150000_golf_bell_card_data_and_keep (unchanged, still held)
```

### Changed (desktop only)

- The Bell opens a 420px glass panel, its top right under the Bell, over the
  blurred, dimmed and inert app (the search's blur layer, C0). A glass copy
  of the Bell, with its badge, stays sharp above the blur and closes it, as
  do the scrim and Esc; focus goes back to the Bell.
- Inside is the phone's one-at-a-time sheet on today's queue: Focus (one card,
  Up next, Keep until tomorrow, the Done ring) and All (the briefing and the
  list). A One at a time / All switch in the head swaps them; One at a time is
  unlit when nothing is waiting.
- Keys: ← clears (marks read), → keeps until tomorrow, Space opens More,
  Enter opens the item. Enter and Space on a button press that button. Tab
  stays in the panel. ⌘K closes the Bell and opens the search: one glass
  overlay at a time.
- A CoachHelm card shows only for a real CoachHelm notification.
- Reduce Motion: a 150ms fade, no slide or scale. Reduce Transparency: a solid
  panel and a 50% scrim, no blur.

### Also

- `bell-focus.css` no longer wraps the sheet in the phone media query: its
  classes are drawn only by the phone sheet and the glass panel, so nothing
  else changes. The loading skeleton's avatar no longer stretches into a pill
  (phone and desktop).
- The phone sheet's Tab trap now counts only real Tab stops.
