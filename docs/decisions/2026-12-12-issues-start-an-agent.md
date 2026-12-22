# Every new GitHub issue starts an agent

**Date:** 2026-12-12 · **Decided by:** Nick: "when every issue is created, you
start working on" it

When Nick, or anyone who can push to this repo, opens an issue, the Claude Code
job on GitHub works on it and opens a pull request. Issues opened by a bot never
start one, and the `no-agent` label opts an issue out.

**Rule today:** `.github/workflows/claude-code.yml`.
