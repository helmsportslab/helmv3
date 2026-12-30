# P017 — Changelog

## 2026-12-23 — Practice make-ups are taken out

```text
Design package: none (owner, 23 Dec 2026: "No practice makeup's")
PR/commit:      agent/remove-practice-makeups
Contract IDs:   170613 and 170614 retired; CH-17215 and CH-17216 retired
Actions:        createPracticeMakeup and completePracticeMakeup removed
Data impact:    none (no migration; existing rows stay, unread by these screens)
Held items:     none
```

### Changed

- A coach's published plan no longer offers Make-up, and Practice home no
  longer counts make-ups open.
- A player's Practice home no longer draws make-up cards.
- Own work is unchanged. Its action file is now `practice-own-work.ts`.
- A make-up tick still waiting on a phone is not sent and no longer listed.

### Verification

- The practice, data, lib and own-work action tests. Not checked on an iPhone.
