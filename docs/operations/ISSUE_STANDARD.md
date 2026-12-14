# Issue standard

How issues are written in this repository. Set 2026-12-12. The issue forms in
`.github/ISSUE_TEMPLATE/` enforce most of it; this page is the reasoning and the
parts a form cannot check.

An issue here is a work order. Someone who has never seen the problem (Nick, a
partner, Claude Code, Codex, the `agent:ready` action) must be able to open the
right screen, see the problem, find the code, fix it and prove the fix, from the
issue alone. If they would have to ask a question, the issue is not done.

## The ten rules

1. **One problem per issue.** One screen state, one cause. Two symptoms with one
   cause are one issue; one symptom on five screens with five causes is five
   issues under a tracking issue. Related issues are grouped with a tracking
   issue
   (`kind:tracking`) that lists them as a task list or as sub-issues.
2. **A title that names the place and the defect.** Pattern:
   `<Area> · <Screen> (<role>, <viewport>): <what is wrong>`.
   Good: `Clubhouse · Calendar List (player, phone): blank list when the range
   has only past events`.
   Bad: `Calendar broken`, `Polish calendar`.
3. **Exact location.** Production route (`/golf/dashboard/calendar`), role
   (coach, player, both), viewport (phone 402 × 874 WebKit, desk 1440 × 900
   Chromium), theme (light, dark) and the preview fixture that draws it
   (`/clubhouse-preview/calendar-player?view=list`), so the state can be opened
   without signing in.
4. **Pictures, always, for anything a person can see.** At least one screenshot
   of
   the problem as it is today, cropped to the problem, with the defect outlined.
   Phone and desk if both are affected; light and dark if the theme matters.
   Each
   picture has a caption: what it shows, the commit SHA it was taken on, and how
   it
   was taken (fixture, browser, size). A screen that cannot be rendered says so
   and
   why. Before/after pairs go in the fixing PR.
5. **Steps, expected and actual, separately.** Numbered steps from a known
   start.
   Expected says what should happen and why (rule, decision or user need).
   Actual
   says what happens, with exact on-screen text in quotes.
6. **Numbers, not adjectives.** "Too small" is a contrast ratio, a size in pt or
   px,
   a duration in ms, a count. Say how it was measured (tool, element,
   background).
   The targets are in `docs/design/UI_CONSTITUTION.md` and
   `design/refresh/DESIGN_LANGUAGE.md`: text aims for 7:1, tap targets 44 × 44
   pt.
7. **Code location as a permalink.** `path:line` plus a GitHub permalink pinned
   to a commit SHA
   (`https://github.com/njrini99-code/helmv3/blob/<sha>/<path>#L10-L20`),
   so the link still points at the right lines after the file changes. Say why
   that code causes the problem. Name the test file that should catch it.
8. **A proposed fix, labelled as a proposal.** Enough for a first attempt; the
   fixer may find a better one. If the fix crosses an owner decision (for
   example
   the Option F green title bars, 21 Nov 2026), say so and mark the issue
   `needs-partner-decision`.
9. **Acceptance criteria and how to verify.** A checklist a reviewer can tick
   without judgement ("the List view shows the CH-6301 empty state with an
   'Show earlier days' action when every event is before today"), plus the
   commands and screens to check it with (`npm run test:file -- …`,
   `npm run clubhouse:quality`, the fixture URL at both sizes). Real-iPhone
   checks
   are named when the change needs one.
10. **Severity, source and links.** One `severity:` label (definitions below),
    the
    product and surface labels, `source:` for where it came from, and links to
    the
    audit finding (file and finding id), related issues, PRs and decisions.

## Severity

Same scale as `docs/operations/GITHUB_LABELS_AND_PROJECT_SETUP.md`:

| Label | Meaning | Clubhouse examples |
| --- | --- | --- |
| `severity:p0` | Production, security, data loss, or a demo-killing break. Never auto-run Claude. | A screen that fails to render; a wrong score saved |
| `severity:p1` | Major breakage, or a core flow that misleads or dead-ends | A wrong figure shown to a coach; a blank screen state; a contradictory message |
| `severity:p2` | Meaningful but not urgent | A tap target under 44 pt on a common control; an empty state with no next step |
| `severity:p3` | Polish, copy, backlog | A double rule; a placeholder that reads as data |

## Labels for Clubhouse UI/UX issues

`clubhouse`, `kind:ui-ux` (or `kind:bug` for wrong behavior or data),
`product:golfhelm`, one `role:` label (`role:coach`, `role:player`, both when
both), one `severity:`, a `surface:` label when one fits, `design-system` when
the
cause is a shared component or token, `needs-device-check` when only a real
iPhone can confirm it, and `source:` (`source:claude` for agent audits).

Never put `agent:ready` on an issue by hand from a form: that label starts the
Claude Code action (`.github/workflows/claude-code.yml`). Nick applies it.

## Pictures: how and where

- **Never real player data.** The repository is public. Take screenshots from
  the
  preview fixtures (`/clubhouse-preview/<fixture>`, development mode, no
  sign-in)
  or the staging demo team. Never production, never a real player's name, email,
  scores or messages.
- **People filing by hand:** use the form's upload field (drag and drop). GitHub
  stores the file as an attachment; nothing enters git.
- **Agents filing by API:** the REST API cannot attach files. Commit the images
  to
  the `issue-assets` branch (an orphan branch: it shares no history with `main`,
  so
  the rule that screenshots never enter the tree, CONTRIBUTING.md "UI", still
  holds
  for `main`), under
  `issues/<issue-slug>/<NN>-<what>-<role>-<viewport>-<theme>.png`,
  and embed them with a `raw.githubusercontent.com` URL pinned to that branch's
  commit SHA, never to the branch name.
- **Capturing:** `e2e/clubhouse-ui-check/screens.ts` lists the fixture for every
  live screen. Phone: WebKit, iPhone 17 Pro preset (402 × 874, DPR 3). Desk:
  Chromium 1440 × 900. Settle as `e2e/clubhouse-ui-check.spec.ts` does (fonts,
  hydration, animations finished). Outline the defect with a 3 px red box
  (`#d1242f`) and crop to the region; keep one uncropped frame for context when
  the position on the page matters.
- **Captions** name the fixture URL, browser, size, theme and commit SHA.

## Writing

- Plain words. Quote on-screen text exactly. Say who sees it.
- Say what you verified and what you did not ("not checked on a real iPhone").
- Claims from an audit or another person are attributed ("the 12-10 audit,
  finding #14, says…") until checked against current `main`.
- Keep the issue current: when the cause turns out different, edit the body and
  say so in a comment.

## Templates

| Form | Use for |
| --- | --- |
| `00-clubhouse-ui.yml` | Anything visible in Clubhouse (`/golf/dashboard/*`): layout, contrast, copy, empty states, motion, tap targets |
| `01-bug-report.yml` | Wrong behavior or data anywhere, including Clubhouse figures |
| `partner_bug.yml` | Partners and coaches, in their own words; triage turns it into a standard issue |
| `feature_request.yml` | New behavior or an improvement |
| `03-security-report.yml` | Defensive hardening only; live vulnerabilities go to a private advisory |
| `04-chore-tech-debt.yml` | No user-facing change |

`partner_bug.yml` and `feature_request.yml` keep their file names, title
prefixes
and labels (`source:partner`, `agent:needs-triage`, `workflow:bug`,
`workflow:feature`) because the intake automation in
`docs/operations/HELM_MISSION_CONTROL_OS.md` and
`docs/operations/PARTNER_INTAKE_TO_PR_PIPELINE.md` keys on them.

## Sources

- GitHub Docs, [Syntax for issue
  forms](https://docs.github.com/en/communities/using-templates-to-encourage-useful-issues-and-pull-requests/syntax-for-issue-forms)
  (the `upload` element, `type`, `projects`).
- GitHub Changelog, [File uploads in issue
  forms](https://github.blog/changelog/2026-03-05-hierarchy-view-improvements-and-file-uploads-in-issue-forms/)
  (March 2026).
- Common bug-report practice: one problem per report, reproducible steps,
  expected vs actual, environment, evidence, severity
  ([Baeldung](https://www.baeldung.com/cs/write-good-bug-reports),
  [TechSmith](https://www.techsmith.com/blog/bug-report/)).
