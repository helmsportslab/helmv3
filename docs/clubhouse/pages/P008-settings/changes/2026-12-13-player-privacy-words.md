# P008 — Changelog

## 2026-12-13 — Privacy: a player is never told nothing goes to Anthropic

A player's Not allowed state said "CoachHelm sends nothing to Anthropic", which
contradicted the consent sheet: their coach's CoachHelm still reads team data,
the player's rounds included, under the coach's permission.

```text
Design package: none (the section's Card, Row, Group and ActionSheet)
PR/commit: agent/app-store-privacy
Contract IDs: none new (CTL-P008-099, CTL-P008-100, CTL-P008-101 unchanged)
Actions: none new
Data impact: none
Held items: none
```

### Changed

- `settings/privacy-words.ts` holds the Privacy words by viewer; the desktop
  card (`Account.tsx`, `PrivacyCard`) and the phone group
  (`phone/AccountPhone.tsx`, `PrivacyGroup`) read it from the consent gate's
  `viewer`.
- For a player, Not allowed reads "Your own questions, uploads and recaps
  aren’t sent to Anthropic. Your coach’s CoachHelm can still read team data,
  including your rounds."; the withdraw confirm says their own questions,
  uploads and recaps will stop going to Anthropic, with the same sentence about
  the coach; the toast after a withdrawal no longer says "won’t send anything".
- A coach's words are unchanged.

### Verification

- Unit: `shell/__tests__/coachhelm-consent.test.tsx` (coach and player Not
  allowed text; the player's withdraw confirm never says "stop sending
  anything").
- Playwright WebKit, 402 px, staging demo player: Not allowed text and the
  withdraw confirm. Pictures in
  `~/helm-audit-runs/2026-12-13-app-store-privacy/webkit-r4/`. The demo
  player's consent key was removed afterwards.
