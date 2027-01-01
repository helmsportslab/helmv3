---
title: P012 full check of every subscreen
---

## 2026-12-31 — Every subscreen walked in the real app

```text
Design package: none (full check, no new layout)
PR/commit:      claude/full-check-classes
Contract IDs:   CH-12307 (a class left out of an import), 120515
Actions:        none new
Data impact:    none; no migration, no new column
Held items:     the two Classes migrations stay held
```

### Fixed, wiring

- A removed class could come back on the page until a reload: the calendar's
  answer carries the page as it was read before the row went. What the page has
  just written now stands over an older list.
- The class status card was not read again after a class was saved, removed or
  re-synced, so it kept saying the calendar times didn't match.
- A term the coach named one way and an import read another way (Winter and
  Spring) made two terms on the page. They are one, under the coach's name.
- An import that leaves a lab out for its name says it wasn't added, and no
  longer says it is on the schedule.
- The link that adds a class (`?new=1`) opened the form again on a reload.
- Remove class could be closed while it was still removing.
- The coach's name for a term is kept in the days before it starts and after it
  ends. In a term's last three weeks a class read as another term keeps that
  name, because the coach's next term is usually not saved yet.
- A fall with no saved dates was listed under later terms when the coach's
  winter starts before the fall's usual last day.
- An import retried after a lost answer names the class it left out.
- The import's key counts only the classes it will add.

### Fixed, focus and motion

- Focus returns to something useful after every sheet, question and key that
  goes with its own answer. A refused save moves to the field it is about.
- The import's steps, its tabs and its review rows, the break list and an opened
  term move with the shared parts. The desktop In class now panel leaves as well
  as arrives, and grows from the line that opened it.

- The rows an import read are all there when the review opens. They came in one
  by one, which held the list back and pushed it down while it was read.

### Fixed, look

- Day tiles have room for a five-figure start time on a desktop.
- The status strip's bars reach 3:1 on the phone's dark sheet.
- An exam's time fault sits under both of its fields, and names no longer end
  up smaller than their notes at the largest text.
- A warning's mark keeps its size beside a line that wraps.
- The day strip's end hours were cut off or wrapped, and all six ran together at
  the largest text.
- The status card and the sync notice wrap at large text and on a narrow phone.
- Quiet keys line up with the edges of their cards.

### Verification

- `src/clubhouse/__tests__/classes-full-check.test.tsx`.
- Walked signed in on a local database, iPhone and desktop, as head coach,
  assistant coach and player.
