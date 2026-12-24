# P007 — Changelog

## 2026-12-23 — Messages can be edited for 15 minutes, and the rules hold in the database

```text
Design package: none (Messages fixes, items 38, 45)
PR/commit:      claude/youthful-pasteur-u8jaek-2
Contract IDs:   CH-7221 new
Actions:        getGolfMessageEdits (read)
Data impact:    migrations 20261223090400 (edit window, history), 20261223090700 (rules)
Held items:     both migrations wait for a yes; the app applies the same rules without them
```

### Changed

- Edit is offered and accepted for 15 minutes after sending. "Edited" is a
  button that shows the earlier versions (CH-7221 when they don't load).
  Deleting a message deletes them.
- A message of only spaces is refused, the 5,000 limit counts what is kept, and
  a message with a file is trimmed as a plain one is.
- Only a group can be left. A chat of two and the Team Channel say why not.
- With the migrations: the database holds all of the above and sets the sent
  time itself.

### Verification

- `golf-message-rules.test.ts`, `messages.test.tsx`,
  `supabase/tests/rls/golf_message_edit_window.sql`, `golf_message_rules.sql`.

## 2026-12-23 — Mark as unread is saved on the account

```text
Design package: none (Messages fixes, item 33)
PR/commit:      claude/youthful-pasteur-u8jaek-2
Contract IDs:   CH-7026 (now also the save of Mark as unread)
Actions:        getGolfMarkedUnread (read), setGolfMarkedUnread
Data impact:    migration 20261223090200 (marked_unread_at on the person's seat)
Held items:     the migration waits for a yes; until then the browser keeps the mark
```

### Changed

- A chat marked unread stays marked on every device, and counts as 1 in the
  Messages badge when nothing in it is new (muted chats stay out).
- Marks a browser already held move to the account once the column exists.

### Verification

- `messages.test.tsx`, `unread-message-count.marked.test.ts`,
  `supabase/tests/rls/golf_mark_unread_on_seat.sql`.

## 2026-12-23 — A group can be renamed and handed over

```text
Design package: none (Messages fixes, item 37)
PR/commit:      claude/youthful-pasteur-u8jaek-2
Contract IDs:   CH-7038 new, CH-7039 new
Actions:        canManageGolfGroups (read), renameGolfGroup, handOverGolfGroup
Data impact:    migration 20261223090300 (two functions and a readiness check)
Held items:     the migration waits for a yes; until then neither control is shown
```

### Changed

- A coach in a group sees Rename group in its details, on desktop and phone.
- The coach who made it sees Hand over group when another coach is in it, picks
  one, confirms, and can then leave.

### Verification

- `messages.test.tsx`, `group-admin.test.ts`,
  `supabase/tests/rls/golf_group_rename_and_hand_over.sql`.

## 2026-12-23 — Someone who left the team and came back can be added back

```text
Design package: none (Messages fixes, item 39)
PR/commit:      claude/youthful-pasteur-u8jaek-2
Contract IDs:   none new
Actions:        getGolfDepartedMembers (read); Add back uses addGolfGroupMember
Data impact:    migration 20261223090500 (golf_conversation_departures)
Held items:     the migration waits for a yes; until then nothing is offered
```

### Changed

- When someone leaves the team their groups are remembered. Once they are back,
  the coach who made each group sees `"<name> left the team and is back."` with
  Add back in the group's details.

### Verification

- `messages.test.tsx`, `supabase/tests/rls/golf_group_departures.sql`.
