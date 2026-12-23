# Auth catalog (15xxx)

<!-- clubhouse:release-audit:start -->
## Catalog audit — 2026-10-06

Sign-in course scene, welcome, onboarding and dashboard handoff. Check
shortest phone heights, credential zoom/autocomplete, reduced-motion camera
and no blank handoff frames.

See [current all-page evidence](../ALL_PAGE_AUDIT.md#p015-auth). Existing
checklist ticks and catalog identifiers retain their recorded scope. Automated
browser checks do not replace physical keyboard, gesture or
assistive-technology acceptance.
<!-- clubhouse:release-audit:end -->

Routes: `/golf/login` (sign in, and in its panel the reset form and check your
email at `?view=forgot`, owner 2026-10-07, up for owner review; the reset link
in the email still lands on today's `/golf/reset-password`), `/golf/welcome`
(the greeting after it), `/golf/signup` (the code, and the questions before the
account) and `/golf/player` (a new player's questions after it). Sign up follows
Q-96: a roster code signs up a player, a staff code an assistant coach
(instantly, no role picker), there is no head-coach path, and Request access
reaches the owner's inbound list. It changes presentation only: the same
`validateAccessCode`, `signupAction`, `completePlayerOnboarding` and
`submitDemoRequest`, with the rules in
`docs/clubhouse/drafts/auth-onboarding-ground-truth.md`. They are drawn for a
visitor with no role, so they sit outside the dashboard frame and outside
`isClubhouseFor`: the owner's design (`design/handoff/auth/`, approved with
Q-96) is drawn behind its own flag, `golf_clubhouse_front_door`, which is off in
production until the owner says so. With it off, the current pages render
exactly as before. The flag chooses the page that is drawn and nothing else:
both call the same server action (`loginAction`, which resets the shared idle
marker in the response that sets the session cookies) and follow the same
redirects.

The screens: the painted clubhouse hole (a seeded SVG course whose sky follows the viewer's own clock), the form on an ivory panel (a sheet on the phone), and then the welcome: the course fills the frame, the camera pushes to the pin, a ball lands, the greeting focuses in and a card says what has happened since the last visit. There is no auto-advance: the welcome waits for Continue (or Return), then folds the course into the app canvas and hands over.

Where things live:
- Code: `src/clubhouse/screens/auth/` (`SignIn`, `SignInForm`, `ForgotPassword`
  (`ResetForm`, `ResetSent`), `AuthKey`, `auth-view`, `forgot-state`,
  `use-glide`, `Welcome`, `WelcomeStage`, `AuthFrame`, `AuthNotice`,
  `SceneMount`, `GolfScene`, `SceneLayers`, `scene-sky`, `scene-geometry`,
  `scene-ball`, `sign-in-state`, `auth-motion`, `use-hour`, `use-query-param`)
- Shared rules: `src/lib/auth/golf-sign-in-logic.ts` (the six messages, the destination, the stale-bundle guard), used by the current form and this one so they cannot drift
- Loader: `src/clubhouse/data/welcome.ts` (`loadWelcome`), with the pure rules in `welcome-shape.ts` (who is greeted, what the card lists, the last-visit wording)
- Routes: `src/clubhouse/routes/auth.tsx`, chosen by `src/app/golf/(auth)/login/layout.tsx` and `welcome/layout.tsx` through `isClubhouseFrontDoor`
- Tests: `src/clubhouse/__tests__/auth.test.tsx`, `auth-forgot.test.tsx`,
  `auth-logic.test.ts`, `auth-server.test.tsx`, `auth-scene.test.tsx`
- Sign up: `src/clubhouse/screens/onboard/` (`Onboard`, `Steps`, `MemberCard`, `flow`, `logic`, `writes`, `writes-context`), `src/clubhouse/data/onboard.ts`, `src/clubhouse/routes/onboard.tsx`, chosen by `signup/layout.tsx` and `(onboarding)/player/layout.tsx`; tests `onboard.test.tsx`, `onboard-logic.test.ts`
- The front door's other ways in (2026-10-19, up for owner review, no board): `/golf/reset-password` (the page the reset
  email opens), `/golf/join` and `/golf/join/[code]` (a team code, and its confirm), `/golf/staff/join/[token]`,
  `/golf/coach` (a new head coach's questions), `/golf/coach/pending` and `/golf/demo`. Code: `screens/auth/` (`GateFrame`,
  `ResetPassword`, `JoinCode`, `CodeField`, `JoinTeam`, `StaffInvite`, `CoachPending`, `DemoEntry`, `GateLoading`,
  `gate-fields`, `gate-writes`, `reset-state`, `reset-writes`, `join-state`, `join-team-state`, `staff-state`,
  `demo-state`), `screens/onboard/` (`CoachSteps`, `CoachOnboard`, `coach-guard`, `steps-map`), `routes/front-door.tsx`;
  tests `auth-reset`, `auth-join`, `auth-staff`, `auth-demo-pending`, `onboard-coach`, `front-door-routes`. Phone drafts:
  `docs/clubhouse/phone/` (`reset-password`, `join-team`, `staff-invite`, `coach-onboarding`, `coach-pending`,
  `demo-entry`). Preview: `/clubhouse-preview/auth ?screen=reset|join|joinconfirm|staff|pending|demo`,
  `/clubhouse-preview/onboard ?step=cprogram|cprofile|cdone`. The flag chooses the page that is drawn; every read,
  redirect and action is today's.
- The hand-off curtain: `src/clubhouse/lib/handoff.ts` (the fold's last frame held over the route change, lifted by `ClubhouseFrame`); test `handoff.test.tsx`
- Sign-up preview: `/clubhouse-preview/onboard` (`?step=`, `&who=`, `&sim=`, `&hour=`)
- Preview: `/clubhouse-preview/auth` (`?screen=signin|welcome`; sign in
  `&state=coach|player&fail=empty|creds|unverified|rate|network|stale`,
  `&view=forgot` (the reset form; Send answers after 700ms), `&pending=1` (Sign
  in and Send held in flight); welcome
  `&state=coach|player|caughtup|first|failed|noname`; `&hour=8.5` picks the time
  of day)

The time of day is read from the viewer's clock after hydration (the server draws a neutral sky and reserved lines, so nothing mismatches), every 30 seconds and when the tab comes back, in the viewer's own timezone. The greeting word follows the hour: morning 4:30 to 12, afternoon 12 to 17, evening otherwise.

"Since you last signed in" lists the newest three unread items of the notifications feed (`getUnifiedNotifications`), with when the person was last here (`users.last_seen`, which the dashboard heartbeat writes, read before any heartbeat can overwrite it). It is last activity, not literally the last sign-in: Supabase's own `last_sign_in_at` has already been replaced by the sign-in that just happened.

## 150xx Error toasts

These are notices under the form, not toasts: a sign-in that is refused is about
the form, and it stays put until the next attempt answers. While that attempt is
in flight it steps back to half strength, and the answer replaces it in place
(CH-15608). The words are the current form's `getErrorMessage`, unchanged.

| # | When | They see | How | Test |
| --- | --- | --- | --- | --- |
| CH-15001 | The server refuses the credentials ("Invalid login credentials") | "Incorrect email or password. Please check your credentials and try again." in a danger notice (`role="alert"`). Both fields are marked invalid and focus goes to Email. Felt: error (CH-15704) | `failureFor`, `invalidFieldFor` | auth.test › CH-15001; auth-logic.test › CH-15001 |
| CH-15002 | The email is not confirmed | "Please verify your email address before signing in. Check your inbox for the confirmation link." in a warning notice. No field is marked. Felt: warning (CH-15703) | `failureFor` | auth.test › CH-15002 |
| CH-15003 | Too many sign-in attempts | "Too many sign-in attempts. Please wait a moment and try again." in a warning notice. Felt: warning (CH-15703) | `failureFor` | auth.test › CH-15003 |
| CH-15004 | The server cannot be reached | "Unable to reach the server. Please check your internet connection and try again." in a danger notice. Felt: error (CH-15704) | `failureFor` | auth.test › CH-15004 |
| CH-15005 | The app updated in the background and the tab held an old bundle, after the one reload (CH-15906) | "The app updated in the background. Please try signing in once more." in an info notice (`role="status"`: nothing is wrong with the account). Felt: error | `failureFor`, `isStaleBundleError` | auth.test › CH-15906 (and CH-15005) |
| CH-15006 | Anything else throws | "An unexpected error occurred. Please try again." in a danger notice, reported with `logError` (high). Felt: error | `failureFor` | auth.test › CH-15006 |
| CH-15007 | The server answers with any other sentence of its own, such as a lockout ("Too many login attempts. Please try again in 14 minutes.") | Those words, in a danger notice. No field is marked. Felt: error. The sign-in action's own wrong-password text ("Invalid email or password (2 attempts remaining)") is not this: it reads as CH-15001, with the attempts left kept as a second line (`failureForServer`, Q-98); today's form still shows it raw | `failureForServer`, `failureFor` | auth.test › CH-15001 (Q-98), CH-15007; auth-credentials.test |
| CH-15010 | Sign up: the team code cannot be checked (the request never reached the server) | "We couldn't check your code" under the slots, and a warning notice "Unable to reach the server. Please check your internet connection and try again." with Try again, which checks the same code. Felt: error | `checkCode` (`kind: 'net'`), `Code` | onboard.test › CH-15010 |
| CH-15011 | Sign up: the email already has an account | "An account with this email already exists. Please sign in instead, or use a different email." on the Email field, and a danger notice "This email already has a GolfHelm account." with Go to sign in (keeping the invite's returnTo). Felt: error | `accountErrorFor`, `Account` | onboard.test › CH-15011 |
| CH-15012 | Sign up: the account could not be made for any other reason (the server's rate limit, a breached password, the gate expired) | The server's own sentence as it arrives (a breached password on the Password field), otherwise in a danger notice. Nothing typed is lost. Felt: error | `accountErrorFor`, `Account` | onboard.test › CH-15012 |
| CH-15013 | Onboarding: the photo did not upload, or the profile did not save | "That photo didn't upload. Try again, or skip it for now." / "Unable to reach the server…" in a danger notice; Finish setup stays available. Felt: error | `uploadPhoto`, `finishPlayer`, `Photo` | onboard.test › CH-15013 |
| CH-15014 | Request access could not be sent | "Your request didn’t send. Your details are still here. Try again." in a danger notice; every field keeps what was typed. Felt: error | `sendRequest`, `RDetails` | onboard.test › request access |
| CH-15020 | Reset password: the server refuses the request in its own words | Those words in a danger notice under the field; the field is not marked and Send is on again. The action answers the same whether or not the address has an account (no enumeration), so this is rare. Felt: error (CH-15704). Up for owner review (no board) | `ResetForm` | auth-forgot.test › CH-15020 |
| CH-15021 | Reset password: anything else throws (the request never reached the server) | "An unexpected error occurred. Please try again." in a danger notice, reported with `logError`; Send is on again. Felt: error. Up for owner review (no board) | `ResetForm` | auth-forgot.test › CH-15021 |
| CH-15030 | Reset password (the link's page): the server refuses the new password itself (the one already in use, or too easy to guess) | Its sentence in a danger notice under the form, the new-password box ringed, focused and shaken once (CH-15609). Felt: error. Up for owner review (no board) | `describeResetFailure`, `NewPassword` | auth-reset.test › CH-15030 |
| CH-15031 | Reset password: Save fails for a reason that is not about the password (too many tries, no connection, anything else) | "Too many tries. Wait a minute, then try again." / "Couldn’t save. Check your connection and try again." (a fetch failure it detected) or "Couldn’t save. Your changes are kept. Try again." (a throw) / "Couldn’t save your password. Try again." in a danger notice; Save is on again. Felt: error | `describeResetFailure` | auth-reset.test › CH-15031 |
| CH-15032 | Join a team: the server refuses the join (a code that no longer matches, or anything the validator words) | The server's sentence in a danger notice above the key; Join is on again. Felt: error | `joinFailure`, `JoinTeam` | auth-join.test › CH-15032 |
| CH-15033 | Join a team: the request never reached the server | "Couldn’t join the team. Try again." in a danger notice; Join is on again. Felt: error | `joinFailure` | auth-join.test › CH-15033 |
| CH-15034 | Staff invitation: the server refuses the account or the accept for any reason but the wrong account (CH-15944) | The server's sentence in a danger notice, on the field it names when it names one (an email that already has an account adds Go to sign in, carrying this link back); the form is on again. Felt: error | `StaffInvite`, `accountErrorFor` | auth-staff.test › CH-15034 |
| CH-15035 | New coach: the program could not be made (the action rolls the organization, team and coach back together) | The server's sentence, or "Couldn’t finish setting up your program. Give it another go.", in a danger notice under the questions; every answer is kept and Create program is on again. A photo that did not upload says so the same way. Felt: error | `CProfile`, `finishCoach` | onboard-coach.test › CH-15035 |
| CH-15036 | Demo entry: the server refuses (a rate limit, anything `enterDemo` words) or the request fails | The server's sentence, or "Something went wrong. Please try again.", in a danger notice; the form is on again. Felt: error | `DemoEntry` | auth-demo-pending.test › CH-15036 |

## 151xx Validation

| # | When | They see | How | Test |
| --- | --- | --- | --- | --- |
| CH-15101 | Submitted with an empty email or password (the button is off until both are filled, so this is the belt and braces for a pre-hydration submit) | "Enter your email and password to sign in." in a danger notice, the empty field marked and focused. Nothing is sent: an empty pair would record a failed attempt against a blank identity. Felt: nothing (a form's own refusal is silent, Article XX) | `handleSubmit` in `SignInForm` | auth.test › CH-15101 |
| CH-15110 | Sign up: the team code matches no team (or the gate is throttled, which the server reports the same way on purpose, Q-99) | The slots shake and turn red, "That code didn't match a team" under them, and a danger notice "Check the code with your coach and try again. Assistant coaches use the staff code from their head coach." Felt: error. A code of 8 checks itself after a pause; any other length (production has 6 and 9) is checked on Continue | `checkCode`, `codeAutoChecks`, `Code` | onboard.test › CH-15110 |
| CH-15120 | Reset password: Send with no address | "Enter your email address." in a danger notice; the field marked, focused and shaken once (CH-15609); nothing is sent. Editing the address clears it (today's page). Felt: warning (CH-15703). Up for owner review (no board) | `resetEmailProblem`, `ResetForm` | auth-forgot.test › CH-15120 |
| CH-15121 | Reset password: an address that is not one | "Enter a valid email address." the same way. A malformed address never reaches the server (the 2026-09-02 audit's false "sent" screen). Up for owner review (no board) | `resetEmailProblem` | auth-forgot.test › CH-15121 |
| CH-15122 | Sign up, last step, in the iPhone app: the request to join a team was sent | "Request sent. You'll be on the roster when your coach approves it." in a positive notice; the code box and its key are gone and Go to your dashboard is the main key. Felt: success | `AskToJoin` | onboard-resume.test › CH-15122 |
| CH-15123 | The same request was refused or did not send | The server's own sentence (a code that matches no team, already on a team, a request already waiting) or "Your request didn't send. Your code is still here. Try again." in a danger notice; the code stays. Felt: error | `AskToJoin` | onboard-resume.test › CH-15123 |
| CH-15130 | Reset password: Save with no new password | "Enter a new password." in a danger notice; the box marked, focused and shaken once (CH-15609); nothing is saved. Felt: warning | `resetFieldProblem` | auth-reset.test › CH-15130 |
| CH-15131 | Reset password: a rule is missing | The first rule that is not met, in sign up's words ("Use at least 8 characters.", "Add a number.", "That password is too common. Choose another."). The four rules and the bars above it show the rest | `resetFieldProblem`, `passwordProblem` | auth-reset.test › CH-15131 |
| CH-15132 | Reset password: the confirmation is empty | "Enter your new password again.", on the confirmation | `resetFieldProblem` | auth-reset.test › CH-15132 |
| CH-15133 | Reset password: the two boxes differ | "These passwords don’t match.", on the confirmation: on Save, and as soon as the confirmation is left | `resetFieldProblem` | auth-reset.test › CH-15133 |
| CH-15140 | Join a team: Continue with no code | "Enter your team code." in a danger notice; the boxes ringed and shaken once. Nothing is sent: the code is only ever resolved by the server. Felt: warning | `joinCodeProblem` | auth-join.test › CH-15140 |
| CH-15141 | Join a team: fewer than four characters | "A team code is at least 4 characters." the same way (today's page's own limit) | `joinCodeProblem` | auth-join.test › CH-15141 |
| CH-15142 | Staff invitation: the account form is missing something | "Enter your name.", "Enter your email.", "Please enter a valid email address." or the first rule the password misses, in a danger notice; the field marked and focused. Nothing is sent | `staffProblem` | auth-staff.test › CH-15142 |
| CH-15143 | Demo entry and the new coach's questions: an answer is missing | Demo: "Name is required.", "Email is required.", "Enter a valid email address.", "School / Program is required." (today's words). New coach: "Enter your school or organization.", "Add the state.", "Add your first name to continue." The box is marked and focused. Felt: warning | `demoProblem`, `programProblem`, `coachNameProblem` | auth-demo-pending.test › CH-15143; onboard-coach.test › CH-15143 |

## 152xx Didn't load

| # | When | They see | How | Test |
| --- | --- | --- | --- | --- |
| CH-15201 | The welcome's notifications read fails | In the card, under "Since you last signed in": "Updates didn’t load" + "They’ll be waiting in your notifications." It never reads "You’re all caught up" for something it could not check, and Continue is there whatever the reads did. Any read the feed rests on that fails (either table's rows or an unread count), and a missing session, is this: `getUnifiedNotifications` answers `success: false` (placeholders 2026-12-03 #2). Not on the boards: added so the card stays true | `NewsEmpty` in `Welcome`; `loadWelcome` logs `chLogServer('auth', 'welcome.notifications', …)` | auth.test › CH-15201; auth-server.test › CH-15201; notification-teams.test › CH-15201 |
| CH-15290 | A new player's questions (/golf/player): the read of who this account is fails (the coach or player profile, or the declared role when both profiles are unfinished; GAP-S-04) | The sign-in room with "Your game", "We couldn’t check your account just now. Nothing you saved is lost. Try again." and Try again, which re-runs the read. Never the blank player form, so a coach or an onboarded player is never handed player onboarding over a blip; the submit refuses an onboarded coach and rewrites nothing for an onboarded player | `GateFailed` (`screens/auth/GateLoading.tsx`) from `ClubhousePlayerOnboardRoute`, `loadPlayerOnboard` (`failed`, logged `auth onboard.*`), `completePlayerOnboarding` | onboard-load |
| CH-15291 | `/golf/join/[code]`: the team code lookup fails, or the auth server could not be reached to check the session | The sign-in room with "We couldn’t check that code", "Your code may be fine. Nothing was joined. Try again in a moment." and Try again, which re-runs the page's read. Never "That code doesn’t match a team" (CH-15935) for a lookup that could not run, and never a sign-up redirect for a signed-in player over an auth outage. A session the auth server ruled invalid is still signed out, logged | `JoinUnchecked` (`screens/auth/JoinTeam.tsx`) from `ClubhouseJoinUncheckedRoute`; the page logs `golf.join.lookup` and `golf.join.auth` | auth-join.test › CH-15291; join page.test › CH-15291 |
| CH-15292 | `/golf/coach/pending`: the read of the coach or of their approval (the staff row) fails | "We couldn’t check your approval" + "Nothing was changed. Try again in a moment." and Try again (the page's read, the same key as Check again), with Sign out. Never "Waiting for approval" or "your request has been sent" for a read that could not run, so an approved coach is not told to wait; it still looks again by itself once a minute | `CoachPending` (`failed`), from `ClubhouseCoachPendingRoute`; the page logs `golf.coachPending` | auth-demo-pending.test › CH-15292; pending page.test › CH-15292 |

## 153xx Empty

| # | When | They see | How | Test |
| --- | --- | --- | --- | --- |
| CH-15301 | There is an earlier visit and nothing new since | "You’re all caught up" + "Nothing new since your last visit." under "Since you last signed in" and when that was | `NewsEmpty` | auth.test › CH-15301 |
| CH-15302 | No earlier visit on record | The header reads "Your first time in" with no time; "Your team’s updates will show up here" + "Messages, posted rounds and RSVPs land here each time you sign in." | `NewsEmpty` | auth.test › CH-15302 |
| CH-15303 | The name could not be read, or sanitises to nothing | The greeting stands alone ("Good evening.", no second line). Never "Coach Coach" or a bare "Coach" | `resolveWelcomeName`; the `h1` carries the number | auth.test › CH-15303; auth-logic.test › CH-15303 |

## 154xx Loading

| # | When | They see | How | Test |
| --- | --- | --- | --- | --- |
| CH-15401 | The welcome is reading who you are and what is new | The frame and the course already up and moving, with no text yet: the step from sign in is never an empty page, and the course does not restart when the greeting streams in | `WelcomeStage`, with the greeting in a Suspense boundary | auth.test › CH-15401 |
| CH-15402 | A sign-in is in flight (and stays so while it navigates away) | The button reads "Signing in…" with a spinner, `aria-busy`, and is off. It stays the lit green: off-because-empty is the unlit key (CH-15607), in flight is the key working | `SignInForm` | auth.test › CH-15402 |
| CH-15420 | Reset password: a link is being asked for | The key reads "Sending reset link…" with its spinner in the same cell (CH-15607), lit, `aria-busy` and off; a second Send sends nothing. Up for owner review (no board) | `ResetForm` | auth-forgot.test › CH-15420 |
| CH-15430 | The reset link is being checked | "Reset your password", "Checking your link…" with the form's shape held (two empty boxes), so nothing jumps when the fields arrive. The token is verified once | `GateChecking`, `ResetPassword` | auth-reset.test › CH-15430 |
| CH-15431 | Saving the new password | The key reads "Saving…" with its spinner in the same cell (CH-15607), lit, `aria-busy` and off; a second press saves nothing | `GateKey` | auth-reset.test › CH-15431 |
| CH-15432 | Joining a team | The key reads "Joining…", lit and off | `JoinTeam` | auth-join.test › CH-15432 |
| CH-15433 | A staff invitation is reading the session, or the accept or sign-up is in flight | "Checking your session…" under the heading; then the key reads "Joining…" or "Creating your account…" | `StaffInvite` | auth-staff.test › CH-15433 |
| CH-15435 | The demo is checking who is signed in, or entering | "Checking your sign-in…" with the three boxes' shape held (no longer than four seconds); then the key reads "Setting up your demo…" | `DemoEntry` | auth-demo-pending.test › CH-15435 |
| CH-15436 | A team code is being taken to its team | The key reads "Opening…", lit and off; Enter adds nothing | `JoinCode` | auth-join.test › CH-15436 |
| CH-15437 | The email-change link has landed and this browser’s session is being read | "Checking your link…" under "Your new email" | `ConfirmEmail` | auth-confirm-email.test › CH-15437 |

## 156xx Motion

The design's own easings, durations and delays apply on these screens only (a
scoped exception to D-64, recorded in `pages/P015-auth/DESIGN.md`). They are
tokens in `styles/auth-tokens.css` and variants in
`screens/auth/auth-motion.ts`; sign up's are tokens in
`styles/onboard-tokens.css`. Nothing else in Clubhouse changes.

| # | When | They see | How | Test |
| --- | --- | --- | --- | --- |
| CH-15601 | First paint, then a sign-in landing | The form is in the server HTML and the course is not (a neutral gradient stands in, and nothing hydrates differently). The course loads after first paint from the viewer's clock. When a sign-in lands the form slides away, the course takes the whole frame and the veil and tagline fade (720ms), then the welcome route draws itself over the same frame | `SceneMount` (`next/dynamic`, client only), `AuthFrame` `data-phase`, `OPENING_MS` | auth.test › CH-15601 |
| CH-15602 | The welcome draws | From mount: the scrim fades (1.4s at 0.2s), the mark (0.7s at 0.3s), the date rises (0.5s), "Good morning," focuses in out of a blur (1s at 0.64s), the name rises out of its clipped line (1.1s at 1.05s), the card arrives (0.9s at 2.25s) and each item rises 140ms after the one before from 2.55s. The word follows the viewer's hour on the app's one set of buckets, `src/lib/utils/time-of-day.ts` (morning 5 to 12, afternoon 12 to 17, evening otherwise); after dark the type flips to ivory | `auth-motion.ts` variants (`m`, `LazyMotion`), `greetingWord`, `isDarkSky` | auth.test › CH-15602; auth-logic.test › CH-15602 |
| CH-15603 | The welcome's scene plays | The camera pushes toward the pin (scale 1.34, 5.2s; 1.2 on a short window; the phone slides 180 units and scales 1.06 to centre the clubhouse). The foreground pine and bough move out of frame. A ball flies in on a curve (1.65s), hops once and rolls to the cup. The camera is a CSS transform on one wrapper and the ball is a motion value written to two attributes: nothing re-renders | `GolfScene`, `ballAt` | auth.test › CH-15603; auth-logic.test › CH-15603 |
| CH-15604 | Continue is pressed (or Return) | The text slides left and fades (420ms), the course clips to the app canvas (240px from the left, 880ms), the ivory paper fades in over it and the camera pushes to 1.5, then the destination is asked for (1s). Only when the destination is a dashboard page and Clubhouse; otherwise the welcome just leaves (520ms). On the phone the screen fades to ivory. Idempotent: a second tap, or Return on the focused button, starts nothing | `Welcome.proceed`, `WelcomeStage`, `HANDOFF_MS` | auth.test › CH-15604 |
| CH-15605 | Reduced motion, or Settings > Preferences > Animations off | Every transition is 1ms, every loop is paused (the flag holds still, the clouds stop), the camera stops short (1.2), the ball is already on the green, the welcome lands at once and the hand-off is a quick fade (240ms) | `useChReducedMotion`, `auth-tokens.css`, `GolfScene` | auth.test › CH-15605; auth-logic.test › CH-15605 |
| CH-15606 | The tab is hidden | Every loop holds still (CSS animations and the flag's SMIL) and starts again when it is back. The waving flags carry their resting shape, so a scene that mounts (the welcome's taking over from sign in's) never draws a bare pole before the wave starts | `GolfScene` `visibilitychange`, `restOf` in `SceneLayers` | auth.test › CH-15606 |
| CH-15607 | The Sign in key changes state: off (a field is empty), ready, in flight | Off, it is an unlit key pressed into the paper (the soft well, its word engraved in quiet ink), not a faded, desaturated green. Filling both fields lifts that face away and the word takes the green's ink (quick, 180ms). Tapped, "Sign in" leaves upward and "Signing in…" with its spinner rises into the same cell (quick fade, base travel), so the key never reflows; in flight it stays the lit green, `aria-busy` and off, and only the showing label is read. Reduced motion and Animations off: at once | `.ch-au-key`, `.ch-au-submit .ch-btn::before` in `auth.css` | auth.test › CH-15607 |
| CH-15608 | A refusal appears, or the next one replaces it | The notice fades in under the fields (220ms) and what it moves glides there instead of jumping: the button and the phone's forgot link slide down, and on the desktop the centred form rises half as far (a transform-only FLIP over the base beat, 260ms; height is never animated). While the next attempt is in flight the last refusal stays, at half strength, so the button never jumps up under the pointer; the answer replaces it in place and is announced again. Reduced motion and Animations off: the new layout at once | `useGlide` (`use-glide.ts`), `SignInForm`, `.ch-au-err[data-stale]` | auth.test › CH-15608 |
| CH-15609 | A refusal is about the fields (the credentials, an empty field, or the reset form's address) | The fields shake once, 5px either way over 380ms, as a wrong team code does on sign up; a second refusal shakes them again. A refusal that marks no field (an unverified email, a rate limit, the network) does not. Reduced motion and Animations off: still (`--ch-au-t-shake` is 1ms) | `data-shake` on `.ch-au-fields`, `--ch-au-t-shake` | auth.test › CH-15609 |
| CH-15610 | The password eye is pressed | The eye and the slashed eye share one cell and crossfade (quick), the leaving one shrinking and turning away (base); the field itself flips between dots and text at once | `.ch-au-eye__show`, `.ch-au-eye__hide` | auth.test › CH-15610 |
| CH-15611 | The Home link is hovered or pressed | Where a pointer can hover, the paper behind it tints and the chevron leans 2px back, the way the link goes (quick); pressed, a deeper tint. Links do not scale (CH-1606) | `.ch-au-back` in `auth.css` | auth.test › CH-15611 |
| CH-15612 | The panel moves between sign in, the reset form and check your email | The course, the lockup and the panel's chrome stay put. The view slides 12px the way the person is going (on to the reset form and the email; back to sign in) and crossfades, the incoming over base (260ms) and the outgoing over quick (180ms); on the desktop the centred stage glides to its new centre on transform. The leaving view is hidden from assistive technology at once. Under Reduce Motion a 180 ms crossfade with nothing moving; Animations off: at once. Up for owner review (no board) | `Swap` (`kind="slide"`), `useAuthView`, `useGlide` | auth-forgot.test › CH-15612 |
| CH-15620 | Sign up: one question gives way to the next (Continue, a choice, Back) | The question leaving goes the way the flow goes, 10px up when moving on and 10px down on Back, fading over the app's quick beat (180ms), held where it stood so nothing beside it moves. The next rises 16px into place from below (from above on Back) on the design's step curve (720ms), starting 60ms after, so the two hand over in sequence rather than printing over each other; text never blurs. The leaving question leaves the accessibility tree and the tab order at once, and the new one takes focus at its heading. A move is asked by the question on screen, so a second tap on a choice, or a choice's timer after Back, moves nothing (a double tap used to skip the account), and Back waits while the account, the profile or a request is being written, so what it makes lands where it belongs. A long form scrolled down hands over at the top. The browser's Back and the phone's back swipe step one question, as Back does: each move on pushes a history entry for the same address, Back pops it, and the account is never crossed (2026-11-29; before, Back left sign-up). Reduced motion and Animations off: replaced at once | `Turn`, `Hold` and `TURN` in `Onboard`, `.ch-ox-q`, `reduceFlow` (`from`), `useFlow` (history) | onboard.test › CH-15620; onboard-logic.test › moving on (CH-15620); history-back.test |
| CH-15621 | Sign up: the member card fills in as answers arrive | A value's first appearance is the design's flash: it rises into place in brass and dries to green ink (900ms). Each change after that, a letter typed or a step of the handicap, wets it again in brass where it stands, and it dries once the answer rests (1.1s): typing never flickers it out, nothing moves under the reader's eye and nothing counts. The coin settles in (420ms) as it goes from the silhouette to the monogram, green ink on the card's stock, to the photo. A long value ends in an ellipsis. Reduced motion and Animations off: ink at once | `Ink`, `Coin` and `useChanges` in `MemberCard`, `.ch-ox-flash[data-wet]` | onboard.test › CH-15621 |
| CH-15622 | Sign up: progress moves | Desktop: one felt-green thumb slides along the rail to the current section and takes its width (520ms on the step curve); the labels turn ivory exactly under it (a clipped layer, so nothing is laid out again), and a section passed keeps its tick. Phone: "2 of 5" over a hairline that fills to the same point. The thumb and the hairline are decorative; the current section is `aria-current="step"`. Reduced motion and Animations off: at once | `Rail` (`Rail.tsx`), `.ch-ox-rail__thumb`, `.ch-ox-rail__m` | onboard.test › CH-15622 |
| CH-15623 | Sign up: the member card is issued (done, staff done) | One deliberate reveal, no confetti. Desktop: the card the answers built is already on the tray; it lifts 14px with a slight turn and is laid back down (900ms), then the seal presses in at 1.1s. Phone: the card arrives here, rising 40px with 4 degrees of turn (the design's issue, 1.1s), then the seal. Only an issued card plays it: the intro, a request received ("Received today") and a join that failed do not; on the phone their card rises in with its sheet. Reduced motion and Animations off: issued and sealed at once | `.ch-ox-mcw[data-issued]`, `chOxLift`, `chOxIssue`, `.ch-ox-mc__stamp` | onboard.test › CH-15623 |
| CH-15624 | Sign up: an answer is touched or refused | Where a pointer can hover, the green choices lift 2px onto the primary hover's depth, a field's edge darkens, and a next step tints with its chevron leaning 2px on; pressed, a choice sets down 1px and a year tile sinks into its well (none of them scale). A refused field keeps its red edge with a red halo and takes the cursor once its error is drawn; the error line fades in (220ms), and a password rule met ticks in (260ms). Reduced motion and Animations off: at once | `.ch-ox-card`, `.ch-ox-tile`, `.ch-ox-input`, `.ch-ox-nextstep`, `focusField` in `Steps`, `.ch-ox-rules` | onboard.test › CH-15624 |

## 157xx Haptics

Only through `src/clubhouse/lib/haptics.ts`. On the web they do nothing.

| # | When | They feel | How | Test |
| --- | --- | --- | --- | --- |
| CH-15701 | Sign in is tapped | Nothing: the attempt's answer (CH-15702 or CH-15704) is the one haptic (haptics v2, 13 Dec 2026) | `SignInForm` | auth.test › CH-15701 |
| CH-15702 | A sign-in lands | Success | `SignInForm` | auth.test › CH-15702 |
| CH-15703 | A warning-toned refusal (an unverified email, a rate limit; the reset form's missing or malformed address) | Warning | `failureFor` | auth.test › CH-15703 |
| CH-15704 | A danger-toned refusal (the credentials, the network, a stale bundle, anything unexpected; a reset request that fails) | Error | `failureFor` | auth.test › CH-15704 |
| CH-15705 | Continue on the welcome | Medium (`commit`) | `Welcome.proceed` | auth.test › CH-15705 |
| CH-15720 | Send reset link is tapped | Nothing: the answer (CH-15721 or the refusal) is the one haptic (haptics v2, 13 Dec 2026) | `ResetForm` | auth-forgot.test › CH-15720 |
| CH-15721 | A reset link is asked for and the server accepts | Success | `ResetForm` | auth-forgot.test › CH-15721 |

## 158xx Accessibility

| # | What | How | Test |
| --- | --- | --- | --- |
| CH-15801 | A skip link is the first Tab stop and lands on the form | `ch-au-skip` | auth.test › CH-15801 |
| CH-15802 | A refused sign-in is read out as it appears (`role="alert"` for danger and warning) and focus moves to the first invalid field; both fields name the notice in `aria-describedby` | `AuthNotice`, `SignInForm` | auth.test › CH-15802 |
| CH-15803 | The welcome announces its sentence once, when it is final ("Good morning, Coach Reyes."): `role="status"`, `aria-live="polite"`, atomic; the `h1` holds the same words | `Welcome` | auth.test › CH-15803 |
| CH-15804 | The painted course, the tagline and the marks over it are decorative and hidden from assistive technology | `aria-hidden` on `.ch-au-photo` | auth.test › CH-15804 |
| CH-15805 | The password eye is a named, pressed-state button with a hit area past 44px; every other control is at least 44px on the phone | `ch-au-eye`, `auth.css` | auth.test › CH-15805; a11y scan |
| CH-15820 | The panel's view changes | Focus moves with it: to the reset form's Email (today's page focuses it), and to the "Check your email" and "Sign in" headings, so the change is read out. The leaving view is hidden from assistive technology and focus at once; first paint moves nothing. A view that comes back while it is still leaving re-enters as the same copy, so focus follows presence. `useIsPresent` in each view, `Swap` | auth-forgot.test › CH-15920, CH-15921, CH-15922 |

## 159xx Network and UX

| # | When | They see | How | Test |
| --- | --- | --- | --- | --- |
| CH-15901 | The person came from an invite link or a demo link | The returnTo and the demo ref are kept through the round trip (`sessionStorage`), the ref is handed to the server, the "Create an account" link carries the returnTo, and both are cleared once used | `SignInForm` | auth.test › CH-15901 |
| CH-15902 | Where a sign-in goes | Where it goes is decided once, for both forms: a safe returnTo through the welcome for someone onboarded; onboarding with `?joinCode=` for someone with no profile yet (an invite keeps its code); otherwise the server's destination; an unsafe returnTo is dropped (open redirect); onboarding skips the welcome (no name to greet) | `resolveSignInHref` in `golf-sign-in-logic` | auth.test › CH-15902; auth-logic.test › CH-15902 |
| CH-15903 | The welcome is opened with a session the auth server has ruled invalid | Back to `/golf/login` before anything is drawn. A slow or unreachable auth server never does this (it falls back to the local session), and a session read that throws greets by the time of day and says the updates did not load | `loadWelcome`, `WelcomeLoader` | auth-server.test › CH-15903 |
| CH-15904 | `/golf/login?message=` names a notice, or `?error=` says a link could not finish | "Session expired. Please sign in again." / "Password reset successfully. Please sign in with your new password." / "Account created successfully. Please sign in." / "You have been signed out." in a positive notice (`role="status"`) | `SIGN_IN_NOTICES`, `SIGN_IN_LINK_ERRORS` | auth.test › CH-15904 |
| CH-15905 | The App Store build | No "Home" back link (the proxy sends "/" straight back to sign in), no "Have a team code?", no "Create an account" and no "Sign up with your team code" on the pending screen: accounts are made on the web only (owner, 2026-12-14). The proxy sends the app's sign-up, join and staff-join pages to sign in (`src/lib/native/account-creation-routes.ts`) | `isNativeApp` | auth.test › CH-15905; no-signup-in-app.test; account-creation-routes.test |
| CH-15906 | The app updated between load and sign in (a stale bundle: a server action answers with something Next cannot parse) | The page reloads once per tab, silently, then CH-15005 if it happens again: a broken deploy cannot loop the screen | `hasReloadedForStaleBundle`, `markReloadedForStaleBundle` | auth.test › CH-15906 |
| CH-15907 | Either screen loads, on a slow phone or a fast desktop | The form is in the server HTML and is usable before the course exists. The course (and the animation features) load in their own chunks after first paint, the server draws a flat sky in their place, and every moving thing is on its own layer (the flag, the water, the oaks, the clouds, the birds, the stars), so the landscape is painted once and a loop never repaints it. The camera is one transform and `will-change` is set only while it moves | `next/dynamic` (`ssr: false`), `SceneLayers`, `GolfScene` | auth.test › CH-15907 |
| CH-15908 | A read fails, or the course crashes | A failed read on the welcome is logged (`chLogServer('auth', 'welcome.<read>')`); a crash in the course leaves the flat sky and the form untouched and is reported (`chReport`, surface `auth.scene`, low) | `loadWelcome`, `SceneBoundary` | auth-server.test › CH-15908; auth-scene.test › CH-15908 |
| CH-15909 | The window is 820px wide or less (a phone) | The course on top (392px) and the form on a sheet from 352px, grouped rows, the forgot link under the button, the welcome full screen with the clubhouse centred and the list stacked. One structure with the desktop's, switched in CSS at the same width as `useChPhone`, so nothing is chosen by sniffing the device and the server HTML fits both | `@media (max-width: 820px)` in `auth.css` | auth.test › CH-15909 |
| CH-15910 | The keyboard | Enter in Email moves to Password (the keyboard's "next" key); Enter in Password signs in; Return on the welcome continues (CH-15604); focusing a field scrolls the button into view above the keyboard after the keyboard has come up. On the reset form, Enter in Email sends (the keyboard's "send" key) and Send is brought above the keyboard the same way | `SignInForm` (`onKeyDown`, `revealSubmit`), `ResetForm`, `Welcome` | auth.test › CH-15910 |
| CH-15920 | "Forgot password?" is clicked | The reset form opens in the panel with what was typed in Email. The URL gains `?view=forgot`, so the browser's Back returns to sign in and a reload or a link opens the form (the server always draws sign in; the URL is read after hydration). Opened that way the form is where the page starts: drawn in place, with no slide and nothing focused (focus lifted the phone sheet with no keyboard, 2026-11-29). Both links keep today's page as their href, for a new tab, a modified click or no JavaScript. That page sends a signed-out visitor to `/golf/login?view=forgot` (a server redirect in its layout); a signed-in one gets the same form in the same room, their address filled in and Settings as the way back (`SignedInReset`, 2026-11-18; the Fairway page is gone). Up for owner review (no board) | `useAuthView`, `SignInForm`, `forgot-password/layout.tsx`, `SignedInReset` | auth-forgot.test › CH-15920 |
| CH-15921 | A reset link is asked for and the server accepts (its answer is the same whether or not the address has an account) | "Check your email", "We sent a reset link to" the address as it was sent (trimmed and lowercased), and today's sentence on what to do next, with Back to sign in as the one action. Up for owner review (no board) | `ResetSent` | auth-forgot.test › CH-15921 |
| CH-15922 | Back to sign in ("Remember it? Sign in", Back to sign in, or the browser's Back) | Sign in, with the address carried back. The history entry the reset form pushed is popped, not stacked. Reset password itself (the link in the email) is still today's page | `useAuthView` | auth-forgot.test › CH-15922 |
| CH-15930 | The reset link is spent, expired or has no token (or the session ran out between the check and Save) | "This link has expired": what happened, the 1-hour rule, and the one way forward, a field and "Send a new link" (`requestPasswordResetAction`, the same answer whether or not the address has an account; then "Check your email"). Felt: warning | `ResetPassword`, `ResetForm` (its words as a prop) | auth-reset.test › CH-15930 |
| CH-15931 | The reset link was opened on a device signed in as someone else | An info line: whose link it is and that the other session has ended (the link replaces it, as today's page does). Up for owner review (no board) | `verifyLink`, `NewPassword` | auth-reset.test › CH-15931 |
| CH-15932 | The password is saved | "Password updated", "You’re signed in as <address>", and that other devices were signed out; Continue hands over to the dashboard. Felt: success | `Saved` | auth-reset.test › CH-15431 |
| CH-15933 | `/golf/join` | The team code as one box per character over one real input: typing, paste and Backspace as in any field, upper case, a pasted invite link gives up its code, the one-time-code suggestion. Eight boxes and a dash; ten for an older team's longer code | `JoinCode`, `CodeField` | auth-join.test › CH-15933 |
| CH-15934 | `/golf/join/[code]` with a code that names a team | The team, its program, place and season, and who is joining (name, class, address) with "Not you?", before anything is joined | `JoinTeam` | auth-join.test › CH-15934 |
| CH-15935 | A code that names no team (the lookup answered; one that could not run is CH-15291) | "That code doesn’t match a team", what may have happened, one key "Try another code" | `JoinInvalid` | auth-join.test › CH-15935 |
| CH-15936 | The player is already on this team | "You’re already on <team>": the action's `alreadyMember` is a success, as today's | `JoinTeam` | auth-join.test › CH-15936 |
| CH-15937 | The join lands | "You’re on <team>", then the dashboard. Felt: success | `JoinTeam` | auth-join.test › CH-15937 |
| CH-15938 | The wrong person is signed in (a link opened on someone else's browser) | "Not you?" ends the session (a full page load) and returns to this link after sign in | `switchAccount` | auth-join.test › CH-15938 |
| CH-15939 | The player is on another team | The validator's own sentence in a warning notice (nothing is wrong with the code); Join is on again. Felt: warning | `joinFailure` | auth-join.test › CH-15939 |
| CH-15940 | A staff invitation that is not valid | "This invitation isn’t valid", the server's reason (expired, not valid, unavailable), one key to sign in. Nothing about the session is read | `Invalid` | auth-staff.test › CH-15940 |
| CH-15941 | A valid invitation, signed in | What is offered (program, team, role and what it allows), who is signed in with "Not you?", one key "Accept invitation" | `Accept` | auth-staff.test › CH-15941 |
| CH-15943 | "Not you?" on the invitation | Ends the session and returns to this link after sign in | `switchAccount` | auth-staff.test › CH-15944 |
| CH-15944 | The signed-in account already belongs to another program | The server's sentence in a warning notice with "Switch account" (CH-15943). Felt: warning | `wrongAccount` | auth-staff.test › CH-15944 |
| CH-15945 | A valid invitation, signed out | The offer in one row, then Full name, Email, Password (the rules ticking off), "Create account and join"; the account is made and the invitation redeemed with the name. If the account is made but the staff row does not land, the one-button accept follows with the reason | `Create` | auth-staff.test › CH-15945 |
| CH-15946 | The staff invitation lands | "You’re on the staff", the role and program, then the dashboard. Felt: success | `Joined` | auth-staff.test › CH-15941 |
| CH-15950 | A new coach's program is made | "<school> is ready.", the team code in its boxes, Copy code and Copy invite link (`/golf/join/<code>`), "Invite players" (the roster) first and the dashboard second. The coach's member card arrives with its stamp | `CDone` | onboard-coach.test › CH-15950 |
| CH-15951 | The code could not be copied | Nothing is shown as copied; a warning says to select the code above | `CDone` | onboard-coach.test › CH-15951 |
| CH-15952 | Who may see the new-program questions | Today's checks, in today's order: no session is sign in (after five tries); a coach who belongs to a program goes where `getGolfCoachEntry` says; a player goes to the dashboard | `resolveCoachEntry` | onboard-coach.test › CH-15952 |
| CH-15953 | The new-program questions are checking the account | The sign-in room holds the place with "Checking your account…" until it is known | `CoachOnboard` | onboard-coach.test › CH-15953 |
| CH-15960 | `/golf/coach/pending` (the reads answered; a read that failed is CH-15292) | "Waiting for approval": the program, who approves ("Your head coach"), the status, that nothing else is needed; it looks again once a minute while in front of the person and when they return to the tab | `CoachPending` | auth-demo-pending.test › CH-15960 |
| CH-15961 | Check again | The page's own read runs again; still waiting says "Checked just now. Nothing yet."; approved redirects to the dashboard | `CoachPending` | auth-demo-pending.test › CH-15961 |
| CH-15962 | Sign out fails | A danger notice and the link on again. Sign out really ends the session (today's link only goes to sign in) | `CoachPending` | auth-demo-pending.test › CH-15962 |
| CH-15970 | `/golf/demo` | Your name, Work email, School / Program, "Enter the live demo"; `enterDemo` redirects on success. `?destination=coachhelm` lands on CoachHelm | `DemoEntry` | auth-demo-pending.test › CH-15435 |
| CH-15971 | The demo is opened by someone already signed in | "You’re already signed in. Continue where you left off." and one key to where the demo lands | `DemoEntry` | auth-demo-pending.test › CH-15971 |
| CH-15972 | `?message=demo_session_expired` | "Your demo session timed out. Enter your info again to jump right back in." in an info notice; `?ref=` fills the address only when it is one | `DemoEntry`, `refEmail` | auth-demo-pending.test › CH-15972 |
| CH-15980 | `/golf/confirm-email`: the link was good and the change is made, on any device | "Your new email is set", sign in with it, the old one no longer works; Sign in, or Continue where this browser is signed in. Felt: success | `ConfirmEmail`, `confirmEmailResult` | auth-confirm-email.test › CH-15980 |
| CH-15981 | The first of the two links was opened (both addresses must agree) | "One more link to open": this address is confirmed, the other one still has a link, and the old email works until then | `ConfirmEmail` | auth-confirm-email.test › CH-15981 |
| CH-15982 | The link was used, is over an hour old, or brought no answer | "This link has expired": try the new email first, then the old one, and where to send a new link. Nothing is reported as a failure. Felt: warning | `ConfirmEmail` | auth-confirm-email.test › CH-15982 |
