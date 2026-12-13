# P008 — Changelog

## 2026-12-13 — Privacy: CoachHelm and Anthropic

```text
Design package: none (the section's Card and Row)
PR/commit: agent/app-store-privacy
Contract IDs: CTL-P008-099 (Withdraw), CTL-P008-100 (Allow), CTL-P008-101 (phone: CoachHelm and Anthropic row)
Actions: none new
Data impact: auth user_metadata key coachhelm_ai_consent (see P001's note of the same date)
Held items: none
```

### Changed

- Account gains a Privacy card, between Help and legal and Session, with one
  row, "CoachHelm and Anthropic". Allowed: Withdraw, which stores `declined`
  and says CoachHelm will ask again before the next question. Not allowed:
  Allow, which opens the shell's consent sheet.
- On the phone (`phone/AccountPhone.tsx`, `PrivacyGroup`), a Privacy group
  between Sign in and Delete account: the row "CoachHelm and Anthropic" reads
  Allowed or Not allowed. Allowed: an action sheet asks before Withdraw. Not
  allowed: the row opens the consent sheet.
- Outside the shell's consent gate (a fixture with none) neither is drawn.

### Verification

- Unit: `shell/__tests__/coachhelm-consent.test.tsx` (Settings › Account ›
  Privacy, desktop card and phone group).
- Playwright WebKit, 402 px, staging demo coach: Allow from the phone row,
  reload reads Allowed, Withdraw confirm, then the chat route answers 403
  `consent`. Pictures in `~/helm-audit-runs/2026-12-13-app-store-privacy/`.
