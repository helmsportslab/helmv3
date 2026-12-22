# Any agent may merge and apply; only Claude Code on Nick's Mac deploys

**Date:** 2026-12-22 · **Decided by:** Nick, who was shown this advice in the folder review
and said to carry the whole review out. He was not asked about this line on its own

- Any agent, Codex and cloud agents included, may merge an `agent/*` pull request with green checks, and may apply a
  migration that is merged and reviewed.
- Only Claude Code on Nick's Mac deploys. A confirm still appears for each deploy.

**Why:** six files gave three different answers to "may I merge?", so an agent either stopped for no reason or acted
against a rule it had not read.

**Replaces:** "never merge a PR unless Nick asks in that conversation" in the older rules, and the part of
[ADR-2026-10-07](ADR-2026-10-07-agent-autonomy.md) that let every agent deploy.

**Rule today:** `AGENTS.md` "Invariants".
