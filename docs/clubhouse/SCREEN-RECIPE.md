# Screen recipe

How a remaining Clubhouse screen moves to the new look. The layout stays;
components, styling, states and motion change. The design guide
(`docs/design/DESIGN_GUIDE.md`) still leads: its must-meets win over anything
here.

See every part at `/clubhouse-preview/shared-parts` (`?state=loading`, `empty`
or `failed`).

## The look

- Coach Home's look on every page, for both roles. Existing tokens only, no new
  colors. Forest green and brass, white card heads.
- The iPhone header, its green and its rounded lip come from the shell. A page
  draws none of it. Page titles are 34.
- Cards have corner 16, with 16 between them and 20 inside. On iPhone, 12
  between
  and 16 inside.
- The page's side edge is a token, never a number: `--ch-page-gutter` on desktop
  (28, and 40 on a wide window) and `--ch-page-x-phone` on iPhone (16, and 20 on
  a
  large one).
- Brass only for today or the chosen item, the main button, and what needs this
  person.
- Pop-ups: only the pop-up is sharp, all behind it is blurred (the shared parts
  do this). Glass only on floating parts.
- Motion uses `--ch-ease-out`. Press 140, small control 180, expand 240, dialog
  250 in and 180 out, view change 300. Reduce Motion gives a 180 fade. iPhone
  sheets keep the shared sheet's own timing; do not set one on a page.
- Text 4.5 to 1, marks 3 to 1, touch 44. Works at 200% text, at 320 px, with
  VoiceOver and with a keyboard.
- Coach and player each get their own view where both use the screen. Desktop is
  designed for desktop.
- Never: a feature flag, a thicker left border on a card, a phone bottom tab
  bar, made-up data or features.

## The parts

All are in `src/clubhouse/ui/` unless a path is given. Parts marked new were
made for this batch.

| Part | Use it for | What to pass |
| --- | --- | --- |
| `PageHeader` (`Header`) | The page's head | `look="home"` (new), `title`, `eyebrow`, `meta`, `toolbar` |
| `Tile` (`Tile`, new) | Every card | `title`, `meta`, `action`, `level`, `flush`, `list` (the body is rows, so the first starts right under the head), `code` |
| `TileLoading` (`Tile`, new) | A card in waiting | `title`, `rows`, `lead`, `trail`, or bars as children, plus the loaded card's `meta`, `action`, `level`, `flush`, `list`, `code` |
| `PageLoading` (`PageLoading`, new) | The route's loading page | `name`, `title` or `head`, `className`, `canopy`, `code`, cards as children |
| `EmptyState` (`States`) | Nothing yet, or a whole page that failed | `size`, `icon`, `title`, `body`, `action` or `next`, `kind`, `tone` |
| `RefreshNotice` (`RefreshNotice`) | One part failed | `code`, `title`, `body`, `covered` |
| `PageRefreshNotice` (`RefreshNotice`) | Two or more parts failed | `parts` |
| `SectionBoundary` (`SectionBoundary`) | A part that crashes | See the file |
| `Modal`, `FormSheet` | Dialogs and sheets | `Modal`: `head="large"` (new), `title`, `description`, `footer` |
| `Segmented` (`Segmented`) | A view switch | `on="green"` (new) only when it sits on green |
| `shrinkPhoto` (`src/lib/storage/shrink-photo.ts`, new) | A photo upload with a size limit | The file; it returns one under 2 MB, or null when it can't be opened |
| `Badge` (`Badge`) | A state word | `tone`, `dot` |

Notes for use:

- **A page that keeps its own head markup** adds the class `ch-head--home` to
  its head block. The block needs `data-canopy-head` and the page's `main` needs
  `data-canopy`; without both, the desktop title and spacing stay as they were.
- **Cards** sit in an element with class `ch-tiles`, which sets only the gap.
  Use `ch-tiles-page` on `main` when the page has no class that sets its edges.
- **The card's shadow** is coach Home's, `--ch-elevation-card-banded` (the same
  as
  `--ch-home-paper`). `Tile` has it. A card that keeps its own markup uses that
  token, never `--ch-elevation-card`.
- **`flush`** is for rows that run to the card's sides. Those rows then set
  their own side inset, `var(--ch-tile-inset)`.
- **A card in waiting** gets the same `flush`, `meta` and `action` as the loaded
  card. For a chart use `<Skeleton shape="solid">`: a plain one 56 or taller
  draws
  as a card inside the card.
- **`PageLoading`** sets `data-canopy`. Pass `canopy={false}` if the loaded
  page's
  `main` does not have it.
- **Import `styles/tile.css` through the parts.** A page never restyles
  `.ch-tile`; it adds its own class through `className`.
- A shared part that is wrong gets reported to the coordinator. It is never
  copied or patched in a screen's own files.

## States

- **Loading.** The finished page with only its words missing, at the same
  heights: measure both, within 2 px. No spinner. Say what is known: the page
  title and each card's title.
  The fade to the loaded page is already in the shell and needs `PageLoading`,
  or its two marks: `aria-busy` and a label that starts with "Loading".
- **Empty page.** `EmptyState size="page"` with an icon, a title, one line and
  at
  most one button. With no button, say where the
  next step is: `next="page"` (the page head has it) or `next="none"` (this
  person can't act). Write the words for the role: a player is never told to do
  the coach's job.
- **Empty card.** `EmptyState kind="first-run"` inside the `Tile`.
- **Failed page.** `EmptyState tone="danger" size="page"`. It brings its own Try
  again and its offline line. A failed read is never drawn as empty.
- **Failed part.** `RefreshNotice` inside its `Tile`; the rest stays usable.
  With
  two or more, put `PageRefreshNotice` at the top and pass `covered` to each
  part's notice, so the page has one Try again.

## Words for an event

Qualifiers and Tournaments use the same words. They come from
`src/clubhouse/lib/event-state.ts`. Map the screen's status with
`qualifierState` or `tournamentState`, then draw a `Badge` with `eventStateWord`
and `eventStateTone`. A screen never writes the word itself.

| State | Qualifier | Tournament | Coach reads | Player reads |
| --- | --- | --- | --- | --- |
| `upcoming` | Not started | No round today, none left open | Upcoming | Upcoming |
| `today` | Starts today, not begun | A round is today, not in play | Today | Today |
| `live` | Begun, last day not over, with or without a score | A round is in play today | Live | Live |
| `past` | Last day over, still open | An earlier round is still open | Needs closing | Not final yet |
| `finished` | The coach closed it | Every round is final | Finished | Finished |

A tournament between two rounds reads Upcoming, so name the next round beside
it.
Details such as "Waiting on 2 rounds" or "Round 1 suspended" go beside the state
word, not in its place.

"Final" is only for one round's or one card's score, and for standings the coach
has confirmed. "Completed" and "Concluded" are not used.

## Wiring check

Looks and wiring count the same.

1. Before changing a screen, list every control, link, form, pop-up, filter and
   number on it, for each role, with what it does and where its data comes from.
   Start from the page's `WIRING.md` in `docs/clubhouse/pages/` and check each
   row against today's code. Save the table as `wiring-<screen>.md` in the
   project folder `packages/screen-refresh/`.
2. After the swap every row still works: the same action, saved, read back, and
   right after a reload, with the right access for coach, assistant and player.
   Nothing is lost, no button does nothing, no number is made up.
3. Trace each number to its source function or query. Try loading, empty,
   failed, slow, offline, and a double tap on save.
4. A fault on the screen is fixed in its own commit, with a test that fails
   first. If the fix needs a shared file, another screen's file or a database
   change, report it instead.
5. The reviewer checks the table too.

Use test or preview data, never live data.

## Files no screen thread edits

- `config/clubhouse/css-ratchet.json`. Report the new numbers.
- `src/clubhouse/preview/component-catalog.json`, `docs/clubhouse/generated/`
  and every other generated file. A `clubhouse:check` failure caused only by
  these is expected: name it in the report.
- Shared preview files, such as `src/app/clubhouse-preview/[screen]/page.tsx`.
- `src/clubhouse/ui/`, `src/clubhouse/shell/`,
  `src/clubhouse/lib/event-state.ts`
  and the shared styles: `tokens`, `base`, `controls`, `header`, `tile`, `ui`,
  `shell`, `top-bar`, `section-menu` and `bell-focus`. The bell, search and
  section menu thread owns its own files among these.
- Another screen's folder or stylesheet.

Screens import from each other, so keep the name and the inputs of anything
another screen uses. Counted in the code on 30 December:

| Screen | Imports from | Is imported by |
| --- | --- | --- |
| Qualifiers | Home, Live, Tournaments | Tournaments, Calendar, Rounds |
| Tournaments | Calendar, Live, Qualifiers | Qualifiers, Calendar, Rounds |
| Recruiting | none | Team Hub |
| Settings | Classes, Live, first-time setup | Classes |
| Classes | Calendar, Home, Messages, Settings | Settings, Home, Messages |
| CoachHelm | Home, Messages, Practice | Practice |

If one must change, tell the coordinator first and wait.
