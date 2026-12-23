# Shared pieces, second pass — 2026-12-22

A slow page, a drag, an old link, the offline line.

## Opening a page

- A page that is still loading says so at 4 seconds and offers Try again at 10
  (ALL-C30). A profile read that fails no longer sends anyone to set up an
  account again (ALL-C33).
- Pages fetched ahead come one at a time, through one line
  (`shell/ahead-line.ts`), and stop when the reader taps (ALL-C24). After a
  refresh the next tab tapped may show its loading screen, where it was
  sometimes already fetched.
- Every page carries one small error screen, not the whole sign-in room
  (ALL-C12). The session recorder is fetched after the page is up, and never in
  the iPhone app (ALL-C11).
- An old address goes to its final page in one redirect, before anything draws
  (ALL-C34): `next.config.mjs` where both roles go to one place, the proxy
  (`src/lib/golf/old-addresses.ts`) where they differ. A player who opens
  another player's old page gets their own Stats.
- The search, the shortcuts and the bell's cards are fetched apart from the page
  (`lib/later.ts`): ahead while the page sits idle, at once when asked for
  (ALL-C10). That is about 42 KB gzipped off the 276 KB the shell adds to every
  page. CI now holds each page's first download to its recorded size, which only
  goes down.

## Back, and faces

- The browser's Back, or the iPhone's swipe, closes the pop up on top and leaves
  the page (CAL-C23, `lib/sheet-back.ts`).
- A name circle can show a photo, over the initials until it has loaded
  (REC-C28, `ui/AvatarPhoto.tsx`). No screen passes one yet.

## The top bar and the sidebar

- The offline line has its own row in the top bar, so it never lies over a title
  (ALL-C31).
- The page title is looked for again only when it leaves the page, not on every
  change (ALL-C20).
- Names in the sidebar have a 20px line, so the g in Settings is whole
  (ALL-C23).

## Dragging

- The section menu closes on the speed of the last part of a drag, not its
  average; a pause is not a flick, and a drag the phone takes away goes home
  (ALL-C9).
- A bell card, the bell's full view and quick chat move from where they are when
  a finger catches them mid animation (ALL-C18).

## Rounds

- A round with no date is filed on the team's day, not the server's (NEW-4).

## Reading, saving and the bell

- The team is read once for a page instead of by each part of it, and a page no
  longer asks the sign-in service who is there on every open (ALL-C27, ALL-C25).
  The access rules are the same; only the number of reads changed.
- The bell's Mark all read can be undone, clears only what was on screen when it
  was pressed, speaks its full name, and its list fades at the foot (EAR-C55,
  C66, C68).

## Words, titles and switches

- Page titles are in sentence case, and the pages that had none have one
  (EAR-C70, `src/test/static/golf-title-suffix.test.ts`).
- Where the cause of a number isn't in the rounds, every screen says "The rounds
  don't show why yet." (EAR-C72).
- The calendar's tournament form uses the one shared switch; `Switch` takes
  `describedBy` for its help line (EAR-C61).

## Previews

- `course-history` and `round-recover` can be opened with sample data in every
  state, and the UI check and the accessibility run list them (EAR-C71).

## Held by

`shell/__tests__/` (section-menu-nav, bell-focus, nav-label-line, ahead-line,
offline line), `shell/quick-chat/__tests__/drag-catch.test.tsx`,
`src/clubhouse/__tests__/` (large-title, old-addresses, alias),
`src/lib/golf/__tests__/old-addresses.test.ts`,
`src/lib/supabase/__tests__/middleware-golf-old-addresses.test.ts`.
