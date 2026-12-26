# Claude may deploy to production

> **Replaced on December 22** by the rule merged in #3192: a deploy waits for Nick's yes by name. Kept for the history.

**Date:** 2026-12-16 · **Decided by:** Nick, after being asked to run a deploy
himself

Claude Code deploys a commit that is on `origin/main`, with the stamped command,
and then confirms with `npm run release:status` that the site serves it. Nick
still sees a confirm for each deploy.

**Replaces:** "never deploy", and the note of October 14 that a rebuild of the
same commit "is still a deploy".

**Rule today:** `AGENTS.md` "Invariants", for who; `docs/setup/DEPLOY.md` for
how.
