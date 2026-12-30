# P017 — Changelog

## 2026-12-23 — Practice marks kept on the phone go through the sign-out question

```text
Design package: docs/clubhouse/pages/P017-practice
PR/commit:      #3266
Contract IDs:   CH-7036
Actions:        none new
Data impact:    none on the server
Held items:     none
```

### Changed

- A sign-out sends a player's kept own work and make-up marks first, then asks
  about any that can't go. It used to forget them without asking.
- A score or mark that waited more than a week is asked about too.
- Sending one mark moved out of `KeptSender` into `lib/send-kept-ticks.ts`, so
  the page and the sign-out share it. The Practice page looks and works as before.

### Verification

- `src/clubhouse/lib/__tests__/sign-out.test.tsx`
- `src/clubhouse/__tests__/practice-followup.test.tsx`
