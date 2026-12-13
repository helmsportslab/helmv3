# Where it goes in the repo

Phone sheet only. The desktop popover in `shell/Bell.tsx` is untouched.

| File | Change |
| ------ | -------- |
| `src/clubhouse/shell/Bell.tsx` | Phone branch renders `BellBriefing` (List view) and `BellFocus` (Focus view) instead of `BellStacks`. Keeps today's data load, `clearItems`, `writeRead`, `openItem`, Mark all read, team switch, the sheet shell, `useSheetDrag` and the focus trap. Adds one state: `view: 'list' \| 'focus'`, reset to `'list'` on every open. |
| `src/clubhouse/shell/BellStacks.tsx` | No longer used on the phone. Keep for the desktop popover only if it uses it; otherwise retire after the switch. |
| `src/clubhouse/shell/notification-stacks.ts` | Not needed by the new phone sheet (no stacks by kind). Its swipe thresholds (0.34 width, 650 px/s) move to `bell-briefing.ts` constants or are imported. |
| `src/clubhouse/shell/BellHeldRow.tsx` | Reused as is, placed above the briefing card. |
| new `src/clubhouse/shell/bell-briefing.ts` | Pure model: kind words, briefing line, button word per kind, focus queue reducer. Copy from `components/bell-briefing.ts`. Unit-test it. |
| new `src/clubhouse/shell/BellBriefing.tsx` | List view. From `components/BellBriefing.tsx`. |
| new `src/clubhouse/shell/BellFocus.tsx` | Focus view. From `components/BellFocus.tsx`. |
| new `src/clubhouse/shell/bell-briefing.css` | Styles. Imports nothing new; uses `tokens-proposed.css` names. |
| `src/lib/coachhelm/v3/notifications/types.ts` | `DELIVERY_NOTIFICATION_GROUPS`: relabel `pipeline` from "Recruiting updates" to "Team updates" (description "Team invites and join requests."), add push keys for `pipeline` and `profile_views` (SPEC §10). `CH_NOTIFICATION_KIND` in the bell takes its labels from here. |
| `src/clubhouse/styles/tokens.css` | Add the few tokens in `components/tokens-proposed.css` (or alias the section-menu ones if that hand-off lands first; the values are shared). |

## Kit pieces reused (src/clubhouse/ui)

`SwipeRow` + `SwipeAction` (New rows), `Menu` (row twin of the swipe),
`ListPresence` / `PresenceRow` (rows leaving New), `Button` (all buttons:
`primary` for the kind action, `secondary` for Mark read, `ghost` for Keep until
tomorrow and All), `useToast` (all toasts, today's codes), `InlineNotice` (load
error), `EmptyState` (no items), `SkelRows` (loading), `Icon` (kind glyphs,
today's Lucide set), `useChPress` (press scale), `useChMotionMode` (full / fade
/ off).

## Not touched

Desktop popover, Settings notification preferences, push delivery, the badge
context, the server actions.
