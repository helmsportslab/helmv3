# Do the work, don't ask first

**Date:** 2026-12-09 · **Decided by:** Nick

Claude Code on Nick's Mac always has permission to do the work: edit, run
checks, push `agent/*` branches, open and merge its pull requests once the
checks are green, clean up its own checkouts, and fix what it finds. It reports
what it did and asks only when the decision is really Nick's.

**Replaces:** "never merge a PR unless Nick asks in that conversation", for
Claude Code on his Mac. For other agents that still holds.

**Rule today:** `AGENTS.md` "Invariants".
