# P007 — Changelog

## 2026-12-22 — Blocked and reported messages stay hidden everywhere

```text
Design package: docs/clubhouse/pages/P007-messages/DESIGN.md
PR/commit:      claude/project-thread-m62o5x
Contract IDs:   CH-7033, CH-7507
Actions:        CTL-P007-165 (Show message, on a covered message)
Data impact:    migration 20261223035000 (held): public.hidden_from_me and
                get_golf_conversations_with_details
Held items:     the migration waits for its apply; until then the badge and
                the list count hidden messages as before
```

### Changed

- A message from someone the reader blocked, or one they reported, no longer
  counts on the Messages badge, isn't the last line of its conversation,
  doesn't bring a deleted conversation back and isn't in Files.
- Blocking a coach no longer hides what the coach posts in the Team Channel.
  The post is covered, with who it is from and "Show message", so a tee time
  or a van call can still be read.
- When the list of blocked people can't be read, messages from other people
  are covered until it can, rather than shown. The last known list is kept on
  the device and used first.

### Verification

- `src/clubhouse/__tests__/messages-safety.test.tsx`
- `src/clubhouse/screens/messages/inbox/__tests__/conv-preview.test.tsx`
- `src/lib/golf/__tests__/unread-message-count.hidden.test.ts`
- `src/app/golf/actions/__tests__/message-safety-read.test.ts`
- `supabase/tests/rls/golf_messages_hidden_from_me.sql`
