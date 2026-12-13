# P013 — Changelog

## 2026-12-13 — A question not sent for want of consent

```text
Design package: none (the thread's existing failure notice)
PR/commit: agent/app-store-privacy
Contract IDs: none new
Actions: none new
Data impact: none
Held items: none
```

### Changed

- A new failure kind, `consent`: the person chose Not now in CoachHelm's
  consent sheet, or the chat route refused (403) because there is no grant. The
  notice reads "Not sent. CoachHelm needs your permission before it shares
  anything with Anthropic." with Try again, which opens the sheet again
  (`data/coachhelm-chat-error.ts`).
- Plan format asks the consent gate before a sample plan is uploaded and read
  (the sample is read by Anthropic's model). Not now uploads nothing and the
  page reads "Not read. CoachHelm needs your permission before it shares a file
  with Anthropic."; `readPlanFormat` refuses the same way (`kind: 'consent'`)
  without the coach's grant, and that refusal forgets the tab's grant.

### Verification

- Unit: `hooks/coachhelm/__tests__/useCoachHelmChat.consent.test.tsx`,
  `screens/coachhelm/plan/format/__tests__/plan-format-consent.test.tsx`.
