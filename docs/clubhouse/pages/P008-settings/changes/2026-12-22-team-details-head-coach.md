# Team details are read only for an assistant coach

**Pages:** P008 Settings, Team (desktop and phone). P015 sign-up, when a step
fails.

## What a coach notices

- An assistant coach reads the team name and the school, with "Only the head
  coach can change this." There is no Save and no New code. They can still copy
  and share the code.
- The head coach sees no change. A coach whose role check failed keeps the
  fields, and a refused save says the same sentence.
- When creating a team fails part way, the half-made team and school are taken
  away, so the next try starts clean.

## Why

- The database already refuses these saves for an assistant, but without an
  error: no row changes. The screen offered fields that could never save.
- A new team is hidden from its own coach until the staff row exists, so undoing
  it as the coach removed nothing. The undo now runs as the service role, only
  on ids the same call created.

**Code:** `isAssistantCoach` and `HEAD_COACH_ONLY` in `settings/model.ts`;
`undoSignUp` in `actions/onboarding.ts`; `undoNewTeam` in `actions/teams.ts`. No
database change here.

**Tests:** `settings.test.tsx` (settings-07), `settings-server.test.tsx`
(80808), `team-head-coach-only.test.ts`, `coach-onboarding-save.test.ts`.
