# Claude Code on Nick's Mac merges and deploys; everyone else asks

> **Replaced the same day and on December 23** by the rules merged in #3192 and #3243: any agent merges finished work
> once every check is green, and every deploy waits for Nick's yes by name. Kept for the reasons. The rule today is
> `AGENTS.md` "Invariants".

**Date:** 2026-12-22 · **Decided by:** Nick, on December 9 (merging) and
December 16 (deploying), both for Claude Code on his Mac. This page writes the
two down for every agent and settles nothing new.

- Claude Code on Nick's Mac may merge an `agent/*` pull request once its
  required checks pass, and may deploy a commit that is on main. A confirm still
  appears for each deploy.
- Codex, CI and cloud agents merge only when Nick asks in that conversation.
  They never deploy.

**Why:** Nick's permission was in a file that only Claude Code on his Mac reads,
while the shared files said "never merge" to everyone. So an agent either
stopped for no reason or acted against a rule it had read.

**Replaces:** in the shared files, "never merge a PR unless Nick asks in that
conversation" for Claude Code on his Mac only, and the part of
[ADR-2026-10-07](ADR-2026-10-07-agent-autonomy.md) that let every agent merge
and deploy.

**Open, for Nick to decide:** whether Codex and cloud agents may also merge a
green `agent/*` pull request without being asked. The folder review of December
22 suggested yes. Nick has not answered that question, so the answer today is no.

**Rule today:** `AGENTS.md` "Invariants".
