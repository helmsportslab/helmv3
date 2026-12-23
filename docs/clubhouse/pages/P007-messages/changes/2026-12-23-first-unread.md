# P007 — Changelog

## 2026-12-23 — A chat with unread messages opens at the first of them

```text
Design package: none (Messages fixes, item 92; reverses the 10 Nov design, which drew no marker)
PR/commit:      claude/youthful-pasteur-u8jaek
Contract IDs:   none new; CH-7601 reworded
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- A thread picked with unread messages opens at the first of them, under a
  "New" line, on desktop and phone. The line stays for the visit. It always
  opened at the end.
- Over 200 unread, older pages are read until the first one is in.
- With nothing unread, or from a search hit, it opens as before.

### Verification

- `messages.test.tsx` (New line), `thread-anchor.test.tsx`,
  `messages-thread-history.test.tsx`. The test that asserted there is no marker
  was replaced, because the owner now asks for one.

Found in the phone check: the open thread had two siblings keyed by the chat's
id (there before this change), which React can draw twice or leave out. Each
now has its own key. The preview now draws the New line too.
