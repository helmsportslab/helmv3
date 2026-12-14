TITLE: Clubhouse · Settings > Account (both, phone and desk): "Signs you out on this device" signs you out everywhere, and Delete account never says how long it takes or what is kept
LABELS: clubhouse, kind:bug, product:golfhelm, role:coach, role:player, severity:p2, source:claude

## Where

- Production route: `/golf/dashboard/settings?section=account` (and the Sign out item in the desk sidebar menu and the phone account sheet)
- Preview fixtures: `/clubhouse-preview/settings?section=account` (coach), `/clubhouse-preview/settings?state=player` (player)
- Role: both
- Viewport: phone 402 × 874 (WebKit) and desk 1440 × 900 (Chromium)
- Theme: not theme-specific

## Screenshots

SCREENSHOTS_PENDING
- coach-desk-light: Settings > Account, Session card, outlining "Signs you out on this device."
- coach-desk-light: Delete your account? dialog (CH-8501), outlining the description with no timeline and no word on what is kept
- player-phone-light: Account on the phone, the same Delete account confirm
- coach-desk-light: the whole Account section, showing there is no signed-in devices list and no data export

## Steps to reproduce

1. Sign in with the same test account in two browsers (A and B).
2. In A, open Settings > Account and press Sign out under "Signs you out on this device."
3. In B, reload any Clubhouse page.
4. In A again, sign in, open Delete account and read the dialog.

## Actual

- Step 3: B is signed out too. The help text promises "this device" (`Account.tsx:278`), but the Settings button runs `chSignOut` → `chEndSession` → `POST /api/golf/auth/sign-out` (`lib/sign-out.ts:28,64-68`), and the route calls `supabase.auth.signOut()` with no scope for every account except the shared demo (`route.ts:45`). In supabase-js 2.x the default scope is global, which revokes every session. The route's own comment says so ("a global sign out from one of them would end every other visitor's demo"). The client fallback is global first as well (`lib/sign-out.ts:35-41`).
- So there is a "sign out everywhere", but it is hidden behind a label that says the opposite, and there is no way to sign out of just this device. A coach who signs out of a shared team iPad also ends their own phone session without warning.
- Delete account: the row says "Removes your account and everything tied to it." (`Account.tsx:298`) and the dialog says "This permanently deletes your account and the data tied to it. This can't be undone." (`Account.tsx:321`, phone `AccountPhone.tsx:70`). Neither says how long deletion takes, whether messages sent to others or team rounds stay, or that a confirmation follows.
- There is no self-serve data export and no list of signed-in devices anywhere in Settings (`rg -n "export your data|Download my data|signed-in devices" src/clubhouse` returns nothing).

## Expected

- The Sign out label matches what it does. Either it signs out this device only (scope `local`) and a separate, named "Sign out of all devices" does the global sign out, or the label says "Signs you out on every device."
- Delete account says how long it takes, what is kept (for example messages already sent to the team and rounds on a team's record), and that an email confirms when it is done.
- Owner decision, not required by this issue: a devices list and a data export.

Constitution: Article XXIII (The first minute, permissions and trust), "Trust reads as premium": "A list of signed-in devices with 'sign out everywhere'"; "Self-serve data export"; "Account deletion that starts in the app, says how long it takes, confirms when it's done and says what is kept, including content shared with others (App Review 5.1.1(v))". Article XVIII: words must say what the action does.

## Measurements

From source on `b0a82e2`:
- Sign-out call sites that reach the global route: Settings Session card, desk sidebar menu (`Sidebar.tsx:175`), phone account sheet; all go through `lib/sign-out.ts` (the sidebar comment calls it "the one way everywhere").
- Copy that promises this device only: 1 (`Account.tsx:278`).
- Copy that tells the person other devices were signed out: 1, and only after a password reset (`ResetPassword.tsx:340`).
- Deletion timeline or "what is kept" strings: 0. Data export: 0. Devices list: 0.

## Code

- `src/clubhouse/screens/settings/Account.tsx:274-285` (Session card): https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/screens/settings/Account.tsx#L274-L285
- `src/clubhouse/screens/settings/Account.tsx:296-340` (Danger zone and CH-8501): https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/screens/settings/Account.tsx#L296-L340
- `src/clubhouse/screens/settings/phone/AccountPhone.tsx:56-72`: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/screens/settings/phone/AccountPhone.tsx#L56-L72
- `src/clubhouse/lib/sign-out.ts:23-68`: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/lib/sign-out.ts#L23-L68
- `src/app/api/golf/auth/sign-out/route.ts:39-45`: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/app/api/golf/auth/sign-out/route.ts#L39-L45
- `src/clubhouse/screens/settings/hooks.ts:514-530` (useSignOut, its comment also says "this device"): https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/screens/settings/hooks.ts#L514-L530
- Tests: `src/clubhouse/__tests__/settings.test.tsx`; route tests under `src/test/` (search `sign-out`).

## Cause

The route moved to a global sign out on purpose (the demo exception shows it was thought through), but the Settings copy and the `useSignOut` comment still describe the older per-device behaviour. The deletion copy was written for the confirm pattern (CH-8501), not for App Review 5.1.1(v)'s disclosure.

## Proposed fix

Proposal (owner picks the sign-out behaviour):
- Option A: keep global and change the help text to "Signs you out on every device, including this one."
- Option B: make the default `scope: 'local'` and add a second row, "Sign out of all devices", that calls the global sign out.
- Delete account dialog: add one sentence each for timeline, what is kept, and the confirmation email, matching the privacy policy. Mirror on the phone.
- Fix the `useSignOut` doc comment to match.

## Acceptance criteria

- [ ] The Sign out help text matches the scope the route uses (verified with two browsers).
- [ ] If Option B: a separately named "all devices" action exists on desk and phone.
- [ ] The delete confirm (desk and phone) states the timeline, what is kept and that a confirmation follows, and matches the privacy policy.
- [ ] A settings test asserts the new copy; a route test asserts the scope.

## Verify

- `npm run test:file -- src/clubhouse/__tests__/settings.test.tsx`
- Manual: two browsers on one test account; sign out in one; reload the other.
- `/clubhouse-preview/settings?section=account` at 1440 × 900 (Chromium) and `/clubhouse-preview/settings?state=player` at 402 × 874 (WebKit).

## Links

- App Review Guidelines 5.1.1(v): https://developer.apple.com/app-store/review/guidelines/
- OWASP Session Management Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html
- Supabase sign out scopes: https://supabase.com/docs/reference/javascript/auth-signout
- `docs/design/UI_CONSTITUTION.md` Article XXIII.
- Tracking: ISSUE_TRACKING
