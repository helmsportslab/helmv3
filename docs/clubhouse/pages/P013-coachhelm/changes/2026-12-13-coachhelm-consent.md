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

### Verification

- Unit: `hooks/coachhelm/__tests__/useCoachHelmChat.consent.test.tsx`.
