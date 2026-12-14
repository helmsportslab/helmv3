# P001 — Changelog

## 2026-12-12 — The phone bell opens one card at a time

Behind `clubhouse_bell_focus`, off.

```text
Design package: docs/clubhouse/notifications (PR #2980)
PR/commit:      agent/clubhouse-notifications
Contract IDs:   CTL-P001-064 to CTL-P001-082 (new controls in BellBriefing.tsx and BellFocus.tsx)
Actions:        none new (Mark read and Open use clearItems and openItem as today)
Data impact:    reads the data contract's keys from notifications.data (notificationPreviewData); the held
                migration 20261212150000 adds golf_calendar_notifications.data and snoozed_until (not applied)
Held items:     the flag (off everywhere), the migration (HOLD), Settings' per-kind switches
```

### Added

- `shell/BellSheet.tsx`: the phone sheet's two views, Focus and List, and Keep
  until tomorrow on this device (localStorage, `ch-bell-kept`).
  `BellFocusProvider` carries the flag from `data/shell.ts` (`bellFocus`).
- `shell/BellFocus.tsx`: one card at a time, oldest first; swipe left marks
  read, right keeps until 6:00 AM (110px, or 40px past 650 px/s); More or a tap
  grows the card into the full view, which drags down to close; the run ends on
  a ring of what was read and kept.
- `shell/BellBriefing.tsx`: the briefing card ("Newest 9 min ago", "5 unread",
  Go through 5), New, Kept until tomorrow and Earlier; New rows swipe to Mark
  read (SwipeRow) and carry the kind's button word.
- `shell/BellCards.tsx`, `shell/bell-preview.ts`: avatars and the per-kind
  modules (message quote, event date block, join stats, CoachHelm stat and
  score, form, acknowledgements, profile view); plain title and body without
  data.
- `shell/bell-briefing.ts`: the words per kind, the briefing line, the focus
  queue and the keep rules, unit-tested.
- Preview: `&notif=focus` on any screen, with the prototype's samples
  (`preview/PreviewBell.tsx`).

### Changed

- `shell/Bell.tsx`: the phone drop renders `BellSheet` when the flag is on; off,
  the stacks stay. Esc closes a card's full view before the sheet.
- `lib/coachhelm/v3/notifications/types.ts`: the `pipeline` group is "Team
  updates" ("Invites and requests to join your team."), in Settings and the bell
  alike.
