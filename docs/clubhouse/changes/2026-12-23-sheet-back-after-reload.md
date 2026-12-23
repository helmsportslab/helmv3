# Clubhouse changes

## 2026-12-23 — Back closes a pop up after a reload

`lib/sheet-back.ts`: a reload keeps the history entry of an open pop up but
forgets which page it was on. The first pop up opened after a reload now records
the page again, so Back closes the pop up as it should.
