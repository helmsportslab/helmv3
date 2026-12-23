# Shared pieces — 2026-12-22 — no signal keeps the page, a saving sheet stays

Three faults in shared code, each felt on every tab.

## A tap with no signal keeps the page on screen

When Next can't fetch a page it loads the address as a new document. With no
network that replaced the whole app with the iPhone app's offline page, and
anything on screen went with it. Now the page stays, and a line says "You’re
offline. That page needs a connection. This one stays open." (CH-1914).

- A page already fetched ahead still opens. `lib/held-page.ts` asks Next's own
  cache, and what it can't read counts as not held.
- Links, rows, tabs and moves made in code get the same answer. A background
  refresh is skipped until the signal is back.
- It goes by what the phone reports. Wi-Fi that is connected but dead still
  reads as online. Back, forward and `window.location` moves are untouched.
- The phone bar's Back slides the page off before it asks for the one beneath.
  When that is refused, the page comes straight home (`lib/refused-move.ts`).
- `lib/held-page.ts` reads Next internals. A Next upgrade that renumbers them
  fails `held-page.test.ts`.

Held by `src/clubhouse/shell/__tests__/offline-nav.test.tsx`,
`src/clubhouse/shell/__tests__/use-quiet-refresh.test.tsx` and
`src/clubhouse/lib/__tests__/held-page.test.ts`.

## A sheet that refuses to close comes back up

Swiping down a sheet that would not close left it hanging part way down. The
drag now springs it back whenever the close was refused.

Held by `src/clubhouse/lib/__tests__/sheet-release.test.tsx`.

## A sheet can't be dismissed while it saves

Each screen had to tell its sheet that a save was out, and 61 of 98 didn't, so
Escape, a tap outside or a swipe could close the sheet before a failure could
be shown. The sheet now looks for itself: while its own main button is busy,
those three do nothing. A busy secondary button (a search, a share) holds
nothing. A sheet that keeps itself open and says why (the calendar's tournament
and round editors) marks that part `data-ch-says-saving` and is still asked.
The X and Cancel follow once `ui/Modal.tsx` and `ui/FormSheet.tsx` are
free.

Held by `src/clubhouse/ui/__tests__/saving-holds-sheet.test.tsx`.
