# P001 — Changelog

## 2026-12-23 — The app icon carries a number

```text
Design package: none (Messages fixes, item 18)
PR/commit:      claude/youthful-pasteur-u8jaek
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     the push functions need a redeploy; the in-app setting needs a new iOS build
```

### Changed

- A push carries the icon number: unread chat messages plus the bell's number,
  which leaves chat rows out. When it can't be counted, none is sent.
- The app sets the same number once it has read the counts, and again as things
  are read; signing out clears it. In iOS this is a new `helmBadge` handler in
  `GolfBridgeViewController.swift`, so it needs a new build. An older build
  has no handler and nothing changes there.
- The Android function passes the number as `notification_count`.

### Verification

- `app-badge-count.test.ts`, `push.test.ts`, `notification-badge-context.test.tsx`.
- The Swift was not compiled here (no Apple toolchain).
