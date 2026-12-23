# P015 — Changelog

## 2026-12-22 — Someone signed in can open the demo

```text
Design package: none (one state of the demo door)
PR/commit:      agent/crm-demo-templates
Contract IDs:   CH-15971
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- The demo door offered someone with an account only their own dashboard, so the link in an email looked broken.
  It now says the demo opens in place of their account, with "Open the live demo" (CTL-P015-095) and "Go to your
  dashboard" (CTL-P015-096).
- A visitor still in the demo reads "Go back in" (CTL-P015-005, was "Continue to dashboard").

### Verification

- `src/clubhouse/__tests__/auth-demo-pending.test.tsx` › CH-15971.
- Seen in WebKit at 402 px and 1440 px.
