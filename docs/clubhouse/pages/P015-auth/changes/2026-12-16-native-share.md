# Coach onboarding: share the invite link

- The program-created step adds Share invite link beside Copy code and
  Copy invite link where the system share sheet is there (Safari and the
  iOS app). It opens the sheet with the team's join link; refused, it
  copies the link as Copy invite link does; closed, it says nothing.
- Without a share sheet the step is as before.

Code: `CoachSteps.tsx` (CDone), `lib/native-share.ts`.
Verification: `lib/__tests__/native-share.test.ts`, Playwright WebKit at
402x874 with `navigator.share` stubbed.
