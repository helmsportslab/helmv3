# Clubhouse changes

## 2026-12-23 — A pop up timer is safe once its page is gone

`lib/sheet-back.ts`: the short timer that keeps history in step with open pop
ups stops if there is no page left. Nothing on any screen changes. In the unit
tests the page can be closed before the timer fires, and that failed a whole run
by chance.
