# Roster: the invite link opens the system share sheet

- Share invite link uses the shared `chShareOrCopy`
  (`lib/native-share.ts`): the iOS share sheet where there is one, the
  link copied with its toast where there is none or the sheet refuses.
  Closing the sheet says nothing. No haptic: the system sheet owns it.
- Invite players: Copy now sits beside Share whenever Share shows, so the
  link can still be pasted somewhere without the sheet.

Code: `useCopyText.ts`, `Roster.tsx`, `lib/native-share.ts`.
Verification: `lib/__tests__/native-share.test.ts`, Playwright WebKit at
402x874 with `navigator.share` stubbed.
