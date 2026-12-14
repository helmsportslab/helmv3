# P012 — Changelog

## 2026-12-13 — A schedule photo asks before it goes to Anthropic

App Store guideline 5.1.2(i). A screenshot or photo of a schedule is read by
Anthropic's model, so the person says yes first, in the shell's CoachHelm
consent sheet.

```text
Design package: none (the importer's existing error view)
PR/commit: agent/app-store-privacy
Contract IDs: none new (Try again is CTL-P012-038)
Actions: none new
Data impact: none
Held items: none
```

### Changed

- `ImportSchedule`: choosing an image asks the consent gate before the read.
  Not now reads nothing and shows CH-12205 ("Not read" + "Not read. CoachHelm
  needs your permission before it shares a file with Anthropic.") with Try
  again (asks again) and Paste text instead. A PDF, a TXT file and pasted text
  are read on the device and never ask.
- `extractClassesFromScheduleImage` refuses without the sender's grant
  (`kind: 'consent'`, before the rate limit and the model); the reader maps it
  to CH-12205 and the page forgets the tab's grant.

### Verification

- Unit: `__tests__/classes.test.tsx` › CH-12205;
  `app/golf/actions/__tests__/ai-reader-consent.test.ts`.
