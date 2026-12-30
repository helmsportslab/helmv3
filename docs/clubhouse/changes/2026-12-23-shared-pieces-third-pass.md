# Shared pieces, third pass — 2026-12-23

Nothing moves as a page opens, one Back, search by any name.

## Opening a page

- Nothing in the shell animates its size as a page opens, and Reduce Motion
  draws no scrim movement at all (ALL-C13, ALL-C21): the Stats canopy, the menu
  key, its dot and the next-up countdown.
- No page waits for Home's styles (ALL-C28): the start-up skeleton fetches
  Home's outline apart. The dashboard's first styles go from 790 to 631 KB.
  `loading.tsx` shows that skeleton, not an empty page (STAT-C23).
- Home's loading outline is held to the page it stands for (ALL-C29,
  `screens/home/__tests__/skeleton-mirror.test.tsx`).

## Going back

- One Back for every page (QUAL-C31, PRAC-C25, `lib/back-to.ts`): it steps back
  when the page it names is the one before, so the list opens where it was left,
  and otherwise opens that page in this one's place. It never leaves the app.
  `BackLink` and the shell's own bars use it; other screens call
  `useBackTo(parent)`.
- A second tap while a page is leaving does nothing (RND-C29). Back slides over
  the page it returns to (STAT-C19). A push starts after 80 ms with an outline
  if the page is not ready (STAT-C18).

## Finding, holding, typing

- Search finds a name in any word order and without its accents (SET-C33,
  `shell/command/rank.ts`).
- On a desk the page's name and the search field share the bar; a long name ends
  in an ellipsis (ALL-C15).
- A held row's menu opens clear of the row, and above it at the foot of the
  screen (ALL-C8). A swiped row follows the finger that opened it (ALL-C4).
- Every sheet follows the iPhone's keyboard on its own curve (ALL-C6), and a
  sheet still rising can be caught (ALL-C5, `lib/sheet-drag.ts`).
- Quick chat offers dictation only where the page may use the microphone, and
  says so when it fails (APP-C21).

## Held by

`lib/__tests__/back-to.test.tsx`,
`shell/__tests__/{home-first-load-css,top-bar-team-switcher}.test.*`,
`shell/command/__tests__`, `ui/__tests__`, and
`e2e/clubhouse/desk-bar-fit.spec.ts` (run by hand; no workflow lists it yet).
