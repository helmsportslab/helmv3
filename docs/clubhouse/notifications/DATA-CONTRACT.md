# Notifications: data contract

The server fields the bell needs before the rich card modules (date block, RSVP
bar, stats, trend line, score) can show. Today `UnifiedNotificationItem` carries
only a title and a body (`app/golf/actions/unified-notifications*.ts` on `main`
at 9b8db0f), so every card falls back to its one-line meta until these land. The
mapping from these fields to what each card shows is
`components/bell-preview.ts` (`previewFor`, `metaLine`). Copied from SPEC.md §11
so it can be built on its own.

Today `UnifiedNotificationItem` carries only title and body
(unified-notifications-model.ts). Each preview needs these keys in the
notification's `data` JSON, written when the notification is created.
`previewFor()` falls back to `{ t: 'plain' }` whenever a key is missing, so this
can ship kind by kind.

| Kind | Keys |
| ------ | ------ |
| All with a person | `sender_id`, `sender_name` (avatar) |
| messages | `thread_name`, `excerpt` (first 140 chars, server-trimmed) |
| events | `starts_at` (ISO), `event_title`, `location`, `time_label`, optional `previous_time_label`, `reply_note`, `status_label`; RSVP counts come from the event row at read time, not the notification |
| pipeline (join) | `grad_year`, `handicap`, `scoring_avg`, `school` |
| tasks (form) | `due_label`, `status_label`, `overdue_risk` |
| announcements | `acknowledged`, `recipients` (read live, not frozen) |
| coachhelm | `preview`: a `stat` or `score` object as typed in bell-preview.ts |
| profile_views | `viewed_what`, `count_label` |

Privacy: a handicap and scoring average already show on the player's recruiting
profile to coaches; nothing here adds data a recipient can't already open.

## Details are read as the bell opens (1 Jan 2027)

No writer ever filled the keys above, so the rich cards never showed. The bell
now asks `getUnifiedNotifications({ details:
true })`, and `src/lib/golf/notification-details.ts` reads what each item's
address points at: an event's day, place and
answers; a task's due day and who is done; a post's acknowledgements; a joiner's
class year and handicap; a tournament,
qualifier or trip's dates; a round's score and strokes gained.
`shell/BellTicket.tsx` draws it on the
card, `shell/BellRow.tsx` on every row.

- Nothing is stored with a notice, so a moved event shows its new day.
- Read with the reader's own client. A player's reads are cut to their own
  answer, task and acknowledgement, never a count
  or a teammate's name. Who is asking is read first; if that fails, nothing is
  told.
- A read that fails leaves its kind out (the card keeps its title and words) and
  is logged.
- A practice plan's card tells a coach the plan's day, length and blocks. A
  player cannot read plans, so theirs keeps its words.
- A notice whose own words carry a day and place drops them when the card draws
  them, so nothing is said twice.
- Only the bell asks for details; Team Hub's Updates and the badges do not pay
  for them.
