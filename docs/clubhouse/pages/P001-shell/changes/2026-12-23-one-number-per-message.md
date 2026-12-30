# P001 — Changelog

## 2026-12-23 — One line per chat in the bell, and an icon number that ends

```text
Design package: none (the audit's Messages list)
PR/commit:      agent/messages-rest
Contract IDs:   none
Actions:        getAppIconNumber (new, read only), markNotificationRead (a chat's line reads its earlier rows)
Data impact:    a chat's earlier bell rows are marked read with it; reads and marks only the person's own rows
Held items:     a number other than 0 set from inside the app needs a new iPhone build; not tried on a real iPhone
```

### Changed

- The messages of one chat are one line in the bell: "Team chat, 14 new". Tap it
  and the chat opens at the first unread one. Reading the line reads them all,
  and a message that came in later stays new (messages-67).
- Reading a chat also clears its lines in the bell (messages-08).
- The bell's number no longer counts messages, which Messages already counts
  (messages-29). Old rows are named for what they are: "12 older messages",
  "3 older calendar updates" (messages-30).
- Alerts carry the number for the app icon: unread messages plus the bell. The
  number and the delivered alerts clear once nothing is left to read. When the
  number can't be read, the alert goes without one (messages-18).

### Verification

- `src/app/golf/actions/unified-notifications-first-page.test.ts`.
- `src/app/golf/actions/__tests__/notification-teams.test.ts`.
- `src/lib/golf/__tests__/app-icon-number.test.ts`.
- `src/clubhouse/shell/__tests__/app-icon-number.test.tsx`.
