# Claude may deploy to production

**Date:** 2026-12-16 · **Decided by:** Nick, after being asked to run a deploy himself: "Make it so you can that's dumb"

Claude Code deploys a commit that is on `origin/main`, with the stamped command, and then confirms with
`npm run release:status` that the site serves it. Nick still sees a confirm for each deploy.

**Replaces:** "never deploy", and the note of 14 October that a rebuild of the same commit "is still a deploy".

**Rule today:** `AGENTS.md` "Invariants", for who; `docs/setup/DEPLOY.md` for how.
