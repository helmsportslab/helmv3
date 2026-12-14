TITLE: Clubhouse · Onboarding and sign-in errors (both, phone and desk): failures still say "Please", "Something went wrong" and "An unexpected error occurred", and the error-copy test misses them
LABELS: clubhouse, kind:ui-ux, product:golfhelm, role:coach, role:player, design-system, severity:p3, source:claude

## Where

- Production routes: `/golf/onboard` (create account, profile, team steps), staff invite and join-team links, forgot password, demo entry; one shared fallback on every Clubhouse page (`ClubhouseRouteError`)
- Preview fixtures: `/clubhouse-preview/onboard?step=account&sim=network` (network failure on the account step), `/clubhouse-preview/auth?screen=signin&state=coach&fail=network`
- Role: both (onboarding is the first thing a new coach or player sees)
- Viewport: phone 402 × 874 (WebKit) and desk 1440 × 900 (Chromium)
- Theme: not theme-specific

## Screenshots

SCREENSHOTS_PENDING
- coach-phone-light: onboarding account step with `sim=network`, outlining "Unable to reach the server. Please check your internet connection and try again."
- coach-phone-light: onboarding account step with an invalid email, outlining "Please enter a valid email address."
- coach-desk-light: the route error fallback, outlining "Something went wrong on this page"

## Steps to reproduce

1. Run the preview server; open `/clubhouse-preview/onboard?step=account&sim=network` at 402 × 874 and submit the step.
2. Clear the email field, type `coach@`, and submit.
3. Search: `rg -n "Please|Something went wrong|An unexpected error|Something threw us off" src/clubhouse --glob '!**/__tests__/**' --glob '!src/clubhouse/preview/**'`.

## Actual

The main dashboard already follows the house error pattern (`FAILURE_COPY` in `ui/Notices.tsx`: "Couldn't save. Your changes are kept. Try again."), and `error-copy.test.ts` guards it. The first-run screens did not get the same pass:

| Where | String |
|---|---|
| `screens/onboard/logic.ts:251`, `writes.ts:95,119,171`, `Steps.tsx:416` | "Unable to reach the server. Please check your internet connection and try again." (5) |
| `screens/onboard/logic.ts:232,369`, `Steps.tsx:557`, `auth/staff-state.ts:18` | "Please enter a valid email address." (4) |
| `screens/onboard/logic.ts:229` | "An account with this email already exists. Please sign in instead, or use a different email." |
| `screens/onboard/logic.ts:254` | "Too many attempts. Please wait a moment and try again." |
| `screens/onboard/writes.ts:90` | "We couldn't save your profile. Please try again." |
| `screens/onboard/writes.ts:171` | "Something threw us off. Give it another go." |
| `screens/auth/join-team-state.ts:23` | "Failed to join team. Please try again." |
| `screens/auth/StaffInvite.tsx:206,313` | "Could not join the team. Please try again." (2) |
| `screens/auth/DemoEntry.tsx:113` | "Something went wrong. Please try again." |
| `screens/auth/forgot-state.ts:8` | "An unexpected error occurred. Please try again." |
| `data/coachhelm-chat-thread.ts:442` | "… so it isn't being shown. Please ask again." |
| `ui/Notices.tsx:191`, `shell/ClubhouseRouteError.tsx:40` | "Something went wrong on this page" (title; the body is the good `FAILURE_COPY.page`) |
| `screens/rounds/entry/setup-reads.ts:19` | "Something went wrong." (fallback when the error has no message) |

The ratchet in `error-copy.test.ts` looks for `/check your (connection|signal)/`, so "check your **internet** connection" passes it, and nothing bans "Please" or "Something went wrong" in errors.

## Expected

Errors say what happened, then what to do, with no "please", no "invalid", no "something went wrong", in the same voice as `FAILURE_COPY`. For example: "Couldn't reach GolfHelm. Your answers are kept. Try again." and "Enter an email like name@school.edu."

Constitution: Article XVIII (Words, voice and formatting): "Errors say what happened, then what to do, next to the cause, keeping the input, without blame, 'please', 'invalid' or 'oops' … Replace 'Something went wrong' with the case." Its "How to check" asks for "a string lint over UI and server-written copy … for 'Something went wrong', 'Invalid', 'Please' in errors".

## Measurements

From source on `b0a82e2`, excluding tests and `src/clubhouse/preview/**`:
- "Please" in user-facing strings: 19 (onboarding 11, auth 6, CoachHelm 1, Messages "Please acknowledge" 1, the last is a label, not an error, and can stay).
- "Something went wrong" / "An unexpected error" / "Something threw us off": 5 strings.
- "check your internet connection": 5 strings, none caught by the current ratchet.

## Code

- `src/clubhouse/screens/onboard/logic.ts:225-256`: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/screens/onboard/logic.ts#L225-L256
- `src/clubhouse/screens/onboard/writes.ts:88-172`: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/screens/onboard/writes.ts#L88-L172
- `src/clubhouse/screens/onboard/Steps.tsx:416`: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/screens/onboard/Steps.tsx#L416
- `src/clubhouse/screens/auth/forgot-state.ts:8`: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/screens/auth/forgot-state.ts#L8
- `src/clubhouse/screens/auth/DemoEntry.tsx:113`: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/screens/auth/DemoEntry.tsx#L113
- `src/clubhouse/ui/Notices.tsx:185-194`: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/ui/Notices.tsx#L185-L194
- `src/clubhouse/__tests__/error-copy.test.ts:18-27` (the ratchet that misses them): https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/__tests__/error-copy.test.ts#L18-L27
- Preview copies to update with the source: `src/clubhouse/preview/PreviewOnboard.tsx:68,78`.

## Cause

Onboarding and auth error strings came from the older auth flow and were moved into the Clubhouse without the B10 copy pass the dashboard got. The test's regex is narrower than the rule it enforces.

## Proposed fix

- Rewrite the strings above in the `FAILURE_COPY` voice (case, then action, input kept). Keep the classification in `logic.ts` (network, rate limit, stale bundle); only the words change.
- Give the route fallback title the case it knows ("This page hit a problem" is still generic; prefer reusing the `load` title where the error is a load failure).
- Widen `error-copy.test.ts`: ban `/\bPlease\b/` and `/something went wrong|unexpected error/i` in strings under `screens/`, `shell/`, `ui/`, `data/` (allow-list "Please acknowledge"), and change the connection regex to `/check your (internet )?(connection|signal)/i`.

## Acceptance criteria

- [ ] None of the strings in the table remain; replacements end on what to do.
- [ ] `error-copy.test.ts` fails on any new "Please", "Something went wrong" or "check your internet connection" in error copy.
- [ ] Onboarding tests updated for the new copy.

## Verify

- `npm run test:file -- src/clubhouse/__tests__/error-copy.test.ts`
- `rg -n "Please|Something went wrong|An unexpected error" src/clubhouse --glob '!**/__tests__/**' --glob '!src/clubhouse/preview/**'` returns only the allow-listed label.
- `/clubhouse-preview/onboard?step=account&sim=network` at 402 × 874 (WebKit).

## Links

- NN/g error message guidelines: https://www.nngroup.com/articles/error-message-guidelines/
- GOV.UK error message: https://design-system.service.gov.uk/components/error-message/
- `docs/design/UI_CONSTITUTION.md` Article XVIII.
- Tracking: ISSUE_TRACKING
