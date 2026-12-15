# Shared pieces — 2026-12-14 — Section menu reads and an opaque panel

- `shell/section-menu-state.tsx`, `data/section-menu.ts`,
  `data/section-menu-reads.ts`: the phone section menu makes its own reads
  (PLACEMENT.md build order step 4), which had never been built, so every
  phone showed "Calendar couldn't load" and "—" on Calendar, Roster and Stats.
  The next event, the 30-day average, unread CoachHelm insights, the newest
  Team Hub author, the roster size, the waiting chips and the row tails now
  come from the loaders their screens already use (Home's week and "From your
  coach", Stats' counted rounds, the bell's receipts). Read lazily: once the
  phone shell is idle, and again on an open when the copy is over a minute old.
  No page or navigation waits on them. Each field falls back on its own: a
  failed read is unread (and logged), an empty one is "none"; before the first
  answer Up next says "Checking the calendar".
- `shell/menu-data.ts`: `holdLastGood` (a failed field keeps its last value;
  the next event only until it ends), a `loading` state, and an average whose
  to-par is unknown reads "Team average" alone.
- `shell/MenuButton.tsx`: press-down starts a stale read a beat before the open.
- `tokens.css`: `--ch-menu-scrim` made opaque (was 78% light, 80% dark), flat,
  no blur (OPEN-DECISIONS 10): the page beneath was legible between the cards
  on an iPhone, and a ghost of it remained at 97%.
