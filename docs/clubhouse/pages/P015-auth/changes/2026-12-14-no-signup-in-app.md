# P015 — Changelog

## 2026-12-14 — No account creation in the app

```text
Design package: none (App Store compliance)
PR/commit: agent/review-notes
Contract IDs: CH-15905
Actions: none
Data impact: none
Held items: none
```

### Changed

- The app's sign-in no longer shows "Have a team code?"; the pending coach
  screen's "Sign up with your team code" is web only.
- The proxy sends the app's sign-up, team-code join and staff-invite join
  pages (golf, baseball, lifting) to sign in, so an emailed link that universal
  links open in the app cannot reach sign-up there.
- The demo's read-only refusal no longer says "sign up for a free account".
- The web is unchanged: every link and page still works in a browser.

### Why

- Owner, 2026-12-14: "They do not sign up on the app and never will"; App
  Review has refused it before. #2990 had put "Have a team code?" in the app.

### Verification

- account-creation-routes.test (11 paths refused in the app, reached in
  Safari, neighbours untouched) and no-signup-in-app.test.
