# Shared pieces — 2026-12-22 — a page-change timer that outlived its page

`lib/nav-motion.ts` clears its state three seconds after a page change. In a
test the page could be closed by then, and the timer failed a run whose 7,618
tests had all passed. `clear()` now does nothing when there is no page. In the
app there always is one, so nothing changes for a coach or a player.
