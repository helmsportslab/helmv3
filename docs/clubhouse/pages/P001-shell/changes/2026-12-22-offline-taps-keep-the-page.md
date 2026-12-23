# P001 — Changelog

## 2026-12-22 — With no signal, a tap keeps the page on screen

```text
Design package: docs/clubhouse/pages/P001-shell
PR/commit:      claude/project-thread-orenv0
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     the round pages' own part (handed to the rounds lane)
```

### Changed

- With no network, a tap on a tab, a row or a button that opens another page
  keeps the page that is on screen and says "You're offline. That page needs a
  connection. This one stays open." (CH-1914). A page the app already holds
  whole still opens.
- The quiet refresh when the app comes back waits until there is a network.

### Why

Next's router answered a fetch that failed by loading the address as a new
document, so one tap with no signal replaced the running app, and whatever was
typed in it, with the phone's offline page.
