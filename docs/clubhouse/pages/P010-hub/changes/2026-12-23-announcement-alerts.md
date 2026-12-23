# P010 — Changelog

## 2026-12-23 — An announcement alert opens its own post

```text
Design package: none (Messages fixes, item 28)
PR/commit:      claude/youthful-pasteur-u8jaek
Contract IDs:   CH-10392 new
Actions:        none
Data impact:    new alerts save the post's address; old ones are rewritten as read
Held items:     none
```

### Changed

- The bell row, the phone notice and the email of an announcement link to
  `?tab=ann&post=<id>`. Announcements opens with that post expanded, so Got it
  is in front of the player. They all linked to the list.
- A post that isn't listed any more says so (CH-10392).

### Verification

- `push-deep-links.test.ts`, `unified-notifications-model.test.ts`,
  `hub.test.tsx` (a link to one announcement).
