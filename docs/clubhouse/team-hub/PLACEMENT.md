# Team Hub "Next up": where each piece goes in today's Clubhouse

Read against the PR #2980 branch (on `main` at 9b8db0f). Team Hub today is
`src/clubhouse/screens/hub/` with data from `src/clubhouse/data/hub.ts`
(`loadTeamHub`). This redesign keeps the route, the loader and the sheets, and
replaces what each tab draws.

| Piece | Goes in | Uses / replaces | Notes |
| ------- | --------- | ----------------- | ------- |
| Tab bar + thumb | `screens/hub/TeamHub.tsx` (head) | `ui/Segmented.tsx` with `panel` (tab list) and `redraws`; `lib/hub-tabs.ts` `HUB_TABS`, `HUB_TAB_SHORT` | Segmented already moves the thumb first (CH-10603). It needs the 340ms thumb (today 260ms base) or OPEN-DECISIONS #4 keeps 260. Badges: a `badge` slot on `SegOption` (new) or a label node with `ui/Badge`. `components/TeamHubTabs.tsx` shows the wiring. |
| Direction | `lib/hub-tabs.ts` | new `hubTabDir(from, to, role)` | Pure; in `components/hub-tab-logic.ts`. |
| Panel swap | `TeamHub.tsx` | `ui/Swap.tsx` `kind="slide"` `dir` | Today `settle`. See MOTION §2 for the 12 vs 14px question. |
| Remembered scroll / trip | `TeamHub.tsx` | `shell/shell-memory.ts` (session) | Per tab scrollTop and last `tripId`. |
| Main button by tab | `TeamHub.tsx` dock / head action | `ui/Button`; existing sheet openers in `sheets.tsx` | `hubMainAction()` in `hub-tab-logic.ts`. |
| Cascade wrapper | new `.ch-hub-step` class | `components/team-hub.css` | `--i` set by the card order. |
| Count-ups | new `useCountUp` hook | `components/use-count-up.ts`; add `CH_HUB_COUNT` to `lib/motion.ts` | Not `DigitRoll`. |
| Home focal card | `screens/hub/band.tsx` (`HubStrip` today) | `Surface variant="feature"` look | Reads `trips.rows` (upcoming, `toGo`), `week` for Up next. |
| Waiting on / Your queue | `screens/hub/widgets.tsx` | reads `ledger` (coach), `rsvps` + `announcements` + `tasks` (player) | Existing reply/ack/tick actions unchanged. |
| Next 7 days | `widgets.tsx` | `week.days`, `rsvps.rows` counts | — |
| Latest post | `widgets.tsx` | `announcements.rows[0]`, `updates.rows.slice(0,3)`, newest file | — |
| Announcements tab | `parts.tsx` | `ChHubAnnouncement.notAcked`, `ackCount`, `recipients` | Read margin is new layout; data exists. Remind them needs a new action (OPEN-DECISIONS #1). |
| Travel tab | `parts.tsx`, `TravelerClasses.tsx`, `trip-edit.tsx` | `trips.rows`, `tripEvents.rows`, TravelerClasses clash rows | Day-by-day timeline groups `tripEvents` by `date` for the trip's span. |
| Documents tab | `parts.tsx` | `documents.folders`, `ChHubFile.isPublic` | Drop zone uses today's upload action; hint copy is new. |
| Tasks tab | `band.tsx` (`TaskBoard`), `parts.tsx` | `tasks.rows`, `done`, `status`, `taskOrder` | Player tick + Undo uses today's complete/uncomplete actions. |
| Empty, fail, skeleton | `parts.tsx` today's state blocks | `ui/CrhStateBlock`, `ui/CrhSkelCard`, `ui/Retry` (`PageRetry`), `ui/EmptyShape` | `components/hub-states.tsx`. |
| Copy | inline today | `components/hub-copy.ts` | Every string with its CH- code; New lines marked. Merge into the copy catalog. |
| Styles | new `src/clubhouse/styles/team-hub.css`; tokens merged into `styles/tokens.css` | `components/team-hub.css`, `components/tokens-proposed.css` | Rows join `PRESSED_TARGET` in `lib/press.ts`. |
| Motion exceptions | `lib/motion.ts` | `CH_HUB_CASCADE`, `CH_HUB_COUNT` | Named exceptions with a comment pointing at MOTION.md. |

## Data needs

| Need | Have it? | Where |
| ------ | ---------- | ------- |
| Tab badges | yes | `unackedPostCount`, `overdueTaskCount`; player counts from `announcements.rows` (`needAck && !acked`) and `tasks.rows` |
| Countdown | yes | `ChHubTrip.toGo` |
| Up next event (no trip) | partly | `week.days` first event; Home's up-next loader for beyond 7 days |
| Who hasn't acknowledged | yes | `notAcked` (null when the read failed: show the count alone) |
| Remind them / Remind | **no** | needs a server action and a delivery decision (OPEN-DECISIONS #1) |
| Trip day by day | yes | `tripEvents.rows` (coach); player needs the same events for their trip (today coach-only: **gap**) |
| Class clashes | yes | `TravelerClasses.tsx` |
| Drafts vs shared files | yes | `ChHubFile.isPublic` |
| Untouched tasks line | yes | today's TaskBoard |
| Upload progress | partly | today's upload has busy, not a percentage; the bar can be indeterminate until progress is wired |
| Per-read errors | yes | every slice has `error` |

## Build order suggested

1. Tokens, motion exceptions, `hub-tab-logic.ts` with tests (direction, badges,
   main action, deep links).
2. Tab bar + slide swap + remembered scroll, behind a flag; WebKit at 390px and
   desktop 1280, light and dark, all three motion modes.
3. States (skeleton, fail, banner, empties) for every tab.
4. Home, then Announcements, Travel, Documents, Tasks.
5. Remind once its delivery is decided. Update `docs/clubhouse` hub docs and
   STATUS.md.
