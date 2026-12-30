# P017 — Changelog

## 2026-12-23 — Drills, groups and templates

```text
Design package: rootcause PRAC-C37, C38, C39, C40, C54, EAR-C1, EAR-C29
PR/commit:      see the pull request that adds this file
Contract IDs:   CTL-P017-276 to 280
Actions:        a used name also returns the item that has it (existingId)
Data impact:    none; the drill list reads score_format
Held items:     moving the library's bunker drills out of Short game changes stored rows and
                waits for a yes
```

### Changed

- The drill search also looks in a drill's set-up, area and tags, names first.
  Two filters are new: how long a drill runs, and whether it takes a score.
- An area with no drill is not offered. Filters that leave nothing say so, with
  Show all drills.
- A name already used says so for templates too, and for a drill or a group the
  message opens the one that has it.
- "Used in" counts practices that took place with the drill in the published
  plan, and says when the last one was. Drafts, called off practices and ones
  still to come don't count.
- Use saved groups is in the builder's groups, with Undo. It shows when the
  saved groups can be this plan's split. The groups list no longer has a count
  that was always empty.
- Archiving, saving and deleting say so; an archived drill has Undo.
- Drills, Groups and Templates are fetched once Plans has settled, and as a
  finger lands on a tab, so a switch changes the page under the tabs without its
  loading outline.
