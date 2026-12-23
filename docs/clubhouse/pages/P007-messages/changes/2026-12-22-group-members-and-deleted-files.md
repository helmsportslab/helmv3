# P007 — Changelog

## 2026-12-22 — New group members start from now, the Team Channel follows the roster, deleted files are gone

```text
Design package: docs/clubhouse/pages/P007-messages/DESIGN.md
PR/commit:      claude/project-thread-m62o5x
Contract IDs:   CH-7018, CH-7024, CH-7504
Actions:        CTL-P000-001 (Share the last 25 messages, in Add), CTL-P007-062, CTL-P007-063
Data impact:    a deleted message's files leave the golf-attachments bucket;
                golf_conversation_participants.sees_from (held, 20261223050000)
Held items:     the migration waits for its apply; until then a new member
                reads everything, as today, and Add offers no choice; no file
                leaves storage before 20261223223000 is applied
```

### Changed

- A person added to a group sees what is sent from then on. The coach can tick
  "Share the last 25 messages" in Add; it is off each time Add opens.
- The Team Channel has no Remove. Everyone on the roster is in it, and taking
  someone off the roster takes them out.
- Deleting a message, or a coach removing one, also takes its photos and files
  out of storage. A reported message keeps its files for the review.
- Only the sender's own files go. A file somebody else uploaded, or one another
  message uses, stays. The database decides, once
  `20261223223000_golf_deleted_message_files.sql` is applied; until then no file
  is removed.

### Verification

- `src/clubhouse/__tests__/messages.test.tsx`
- `src/app/actions/__tests__/golf-group-members.test.ts`
- `src/app/actions/__tests__/delete-message-poll.test.ts`
- `src/app/golf/actions/__tests__/message-safety-remove.test.ts`
- `src/lib/golf/__tests__/deleted-message-files.test.ts`
