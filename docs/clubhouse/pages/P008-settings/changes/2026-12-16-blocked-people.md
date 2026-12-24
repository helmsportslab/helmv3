# P008 — Changelog

## 2026-12-16 — Account: Blocked people (App Store 1.2)

```text
Design package: none (the section's Card, Group, NavRow and ListSheet)
PR/commit:      agent/ugc-safety
Contract IDs:   CTL-P008-102, CTL-P008-103; CH-8031, CH-8218, CH-8305
Actions:        listBlockedGolfUsers, unblockGolfUser
Data impact:    reads golf_user_blocks (20261216120000, HELD)
Held items:     20261216120000_golf_ugc_reports_blocks.sql; until it is applied the list is not drawn
```

### Changed

- Account has "Blocked people": a card under Privacy on desktop, a row that
  opens a sheet on the phone. Each person has Unblock. Loading shows skeleton
  rows, a failed read shows "The people you blocked didn’t load" with Try again
  (CH-8218), and an empty list says how to block someone (CH-8305). A failed
  unblock is a toast (CH-8031).
