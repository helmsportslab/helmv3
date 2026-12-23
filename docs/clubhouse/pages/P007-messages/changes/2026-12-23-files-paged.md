# P007 — Changelog

## 2026-12-23 — Shared files say how many there are and page

```text
Design package: none (Messages fixes, item 43)
PR/commit:      claude/youthful-pasteur-u8jaek
Contract IDs:   none new; CH-7214 also covers a next page that fails
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- "Photos and files" shows the conversation's total. Past 100, "Show more
  files" reads the next page. The list stopped at 100 and said nothing.

### Verification

- `message-attachments-conversation-files.test.ts`, `messages.test.tsx`.
