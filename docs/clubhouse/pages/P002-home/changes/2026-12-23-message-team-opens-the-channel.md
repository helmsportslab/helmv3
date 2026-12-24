# P002 — Changelog

## 2026-12-23 — "Message team" opens the Team Channel

```text
Design package: none (Messages fixes, item 44)
PR/commit:      claude/youthful-pasteur-u8jaek-2
Contract IDs:   none new
Actions:        coach Home loader (read)
Data impact:    none; migration 20261223090600 narrows who reads a group's row
Held items:     the migration waits for a yes
```

### Changed

- "Message team" opened the team's oldest group chat, which could be a
  coach-made group. It opens the Team Channel.

### Verification

- `home-reads.test.ts`, `supabase/tests/rls/golf_conversation_read_scope.sql`.
