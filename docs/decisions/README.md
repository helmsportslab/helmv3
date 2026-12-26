# Decisions

What was decided, when, and what it replaced. A decision lands here the same day it is made.

- `<date>-<slug>.md`: **Nick's decisions.** One short file each: what he decided, the date, what it replaces, and the file
  that carries the rule today.
- `ADR-<date>-<slug>.md`: engineering decisions about how this repo and its tools are built, with the options that
  were turned down. Write one when a change is a new structure, settles two competing sources of truth, or reverses an
  earlier decision. A bug fix does not need one.

The newest dated decision wins over older text. The rule itself lives in one place (the "Rule today" line of each
file); the decision explains it and does not repeat it.

| Date | Decision |
| --- | --- |
| 2026-12-22 | [Claude Code on Nick's Mac merges and deploys; everyone else asks](2026-12-22-who-merges-and-deploys.md) (replaced) |
| 2026-12-22 | [Which model does which work](2026-12-22-models.md) (replaced) |
| 2026-12-16 | [Claude may deploy to production](2026-12-16-claude-deploys.md) (replaced) |
| 2026-12-12 | [Every new GitHub issue starts an agent](2026-12-12-issues-start-an-agent.md) |
| 2026-12-12 | [Text sits where it reads](2026-12-12-text-sits-where-it-reads.md) |
| 2026-12-11 | [No division comparison, ever](2026-12-11-no-division-comparison.md) |
| 2026-12-11 | [Agents apply reviewed migrations](2026-12-11-agents-apply-migrations.md) (narrowed December 23) |
| 2026-12-11 | [Ask can act, after a Confirm](2026-12-11-ask-can-act.md) |
| 2026-12-10 | [One version of everything: no feature flags](2026-12-10-no-feature-flags.md) |
| 2026-12-09 | [Do the work, don't ask first](2026-12-09-do-the-work.md) |
| 2026-12-09 | [Which browser checks what](2026-12-09-which-browser.md) |
| 2026-12-09 | [Local work reads staging](2026-12-09-local-reads-staging.md) |
| 2026-12-09 | [No scheduled checks](2026-12-09-no-scheduled-checks.md) |
| 2026-12-09 | [Readable first](2026-12-09-readable-first.md) |

Engineering decisions: [knowledge authority](ADR-2026-08-30-helm-knowledge-authority.md),
[sandbox file access](ADR-2026-08-30-sandbox-filesystem-allowwrite.md),
[Bridge control plane](ADR-2026-09-03-control-plane-owner-decisions.md),
[control-plane reset](ADR-2026-09-05-control-plane-reset.md),
[demo seeding](ADR-2026-09-06-demo-seed-scope.md),
[agent autonomy](ADR-2026-10-07-agent-autonomy.md).
