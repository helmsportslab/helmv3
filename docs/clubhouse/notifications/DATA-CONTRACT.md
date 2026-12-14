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
