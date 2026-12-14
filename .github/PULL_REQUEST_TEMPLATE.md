<!--
  How to fill this in: docs/operations/PR_FORMAT.md. Every heading stays; a section that does not apply says
  "None." and why. Replace each comment with your text and delete the comments before marking the PR ready:
  squash-merge makes this body the commit message on main. Mission Control parses Summary, Partner-readable
  summary, Type of change, Area and Git Activity Timeline note by their exact headings, so do not rename them.
-->

## Summary

<!-- Two to four sentences: what this PR does, for whom, and why now. Name the outcome, not the activity. Link
     issues with "Closes #123". If it is still a draft, say what is left. -->

## Partner-readable summary

<!-- Plain English for Helm partners, in this shape, question marks included (Mission Control splits on them):
     What was broken or missing? ...  What changed? ...  Why it matters? ... -->

## Type of change

- [ ] Bug fix
- [ ] Feature / new behavior
- [ ] Refactor (no behavior change)
- [ ] Performance
- [ ] Security / RLS / auth
- [ ] Database migration
- [ ] iOS / native shell
- [ ] CI / tooling / chore
- [ ] Docs only

## Area

<!-- One word first (Mission Control reads it): golf, baseball, coachhelm, bridge, platform, mobile or shared.
     Then, optionally, the screens or packages, e.g. "golf · Clubhouse Calendar, Roster". -->

## Risk level

- [ ] Low: docs, copy, isolated UI, or a small contained fix
- [ ] Medium: product behavior or a shared component changed
- [ ] High: auth, RLS, migrations, cron, secrets, payments, destructive data flow, or broad architecture

<!-- One line: why this level, and who would notice if it broke. -->

## Git Activity Timeline note

<!-- One sentence n8n reuses in the partner timeline, e.g. "Calendar events stay on the correct day after a
     timezone change." -->

## What changed

<!-- Grouped by feature or screen (### per group). Each item: what was wrong or missing, what it does now, and
     where (path). Behavior first, code second. Every user-visible change is listed; so is every test added,
     changed or removed, with why. -->

## Why this approach

<!-- The approach and the alternatives you rejected, with the reason. Link the spec, plan, design rule or owner
     decision it follows (with its date). "None." for a mechanical change. -->

## How it was verified

<!-- A table of what actually ran, with real results. A check you did not run is not listed here.

| Check | Command or method | Result |
| --- | --- | --- |
| Unit tests | `npm run test:file -- <paths>` | 412 / 412 passed (31 files) |
| Typecheck | `npm run typecheck` | pass |
| UI, phone width | Playwright WebKit, 402 px, light/dark, largest Text Size | as expected; screenshots below |
-->

## Not verified and known failures

<!-- Every check that did not run (and why), every check that fails (and whether it fails on main too), every
     flaky result, and anything you could not reproduce. "None." only if everything that fits the change ran
     and passed. -->

## Screenshots and evidence

<!-- UI changes: before and after, at phone width, in the settings the change touches (dark, largest Text Size,
     Bold Text). Use demo or staging data only: no real player names, minors' data or emails. Non-UI: logs,
     measurements, query plans, or "None." -->

## Risk and rollback

<!-- What could break and who would see it. How to undo it: revert this PR, turn off a flag, or a forward
     migration. Data written by this change that a revert would not undo. -->

## Database and production

<!-- Migrations: file, forward-only, held or not, staging ROLLBACK run with its pgTAP result, RLS covered,
     `npm run db:types` run. Production steps still to do after merge (apply, flag, deploy), and who does them.
     "None." if nothing touches a database or production. -->

## Decisions

<!-- Calls made on a default (question, default taken, who should confirm), and calls left open for Nick (the
     options and the recommended one). "None." if there were none. -->

## Reviewer guide

<!-- Where to start reading, the riskiest files, what is generated or mechanical and can be skimmed, and the
     commands to try it. -->

## Follow-ups

<!-- Work found but left out of this PR on purpose, each with a reason (and an issue link if one exists).
     "None." if there is nothing. -->

## Checklist

- [ ] The title is `type(scope): outcome` and reads as a commit subject (docs/operations/PR_FORMAT.md)
- [ ] `npm run check:changed` passes; `npm run typecheck` and `npm run lint` pass (no new ratchet regressions)
- [ ] Tests added or updated for the behavior change; none weakened, skipped or deleted to get green
- [ ] **Migrations** are forward-only and idempotent (`IF NOT EXISTS` / `DROP POLICY IF EXISTS`), reviewed for
      safety on the single production Supabase project shared by Golf, Baseball and Lift Lab, with no
      destructive `DELETE` / `DROP TABLE` / data rewrite
- [ ] **RLS:** every new or changed table has RLS on with one policy per command, anon revoked where it should
      be, and pgTAP (`supabase/tests/rls/`) covers it
- [ ] **No secrets or personal data** in the diff, the body or the screenshots (keys, tokens, `.env` values,
      emails, real player names); push protection is on, do not bypass it
- [ ] **UI:** design-system primitives (no raw `<button>`/`<input>`, arbitrary `px` or `bg-white`); checked in
      Playwright WebKit at phone width; before/after screenshots above
- [ ] The feature hub in `docs/features/` is updated where behavior changed, and `npm run docs:check` passes
- [ ] The guidance comments in this body are deleted

## Handoff

<!-- Builders: fill this in when the work is done, then hand off (docs/operations/PR_PIPELINE.md). Fixers read
     this instead of re-deriving intent. If this PR is not part of a builder/fixer handoff, write "Not a
     handoff." under the heading instead. -->

- **Spec**: what it does and why; the doc or plan it implements
- **Head SHA at handoff**:
- **Ran** (command, exit code) / **Not run** (why):
- **Screenshots** (UI changes):
- **Flags touched** (name, default) / **Migrations** (file, held or not):
- **Feature doc to update** (from `npm run knowledge:map`):
- **Open risks**:
- **Decisions** (taken on a default, or still open, with the recommended default):
- **Do not touch**:
