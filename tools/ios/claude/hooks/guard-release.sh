#!/usr/bin/env bash
# PreToolUse(Bash): block public releases by an agent. Exit 2 sends the message back to Claude.
# Pushes and merges are limited, not blocked: guard-git.py says which.
set -euo pipefail
input="$(cat)"
cmd="$(printf '%s' "$input" | jq -r '.tool_input.command // empty')"
[ -n "$cmd" ] || exit 0

deny() { printf 'Blocked: %s\nThis needs the person'"'"'s explicit go-ahead. Prepare it, show the exact command, and stop.\n' "$1" >&2; exit 2; }

case "$cmd" in
  # TestFlight uploads are not refused here: Nick lets an agent upload a build he asked for (2026-12-16, 2026-12-21).
  # `helm-ios release` keeps its own gates. Submitting to App Store review stays a person's call.
  *"fastlane"*deliver*)                  deny "submitting to App Store review" ;;
  *"gh release create"*)                 deny "releasing" ;;
  # Vercel deploys are not refused here either (2026-12-16): Nick's own user-level hook asks him before each one.
esac
# A case statement stops at its first match, so pushes and merges get their own.
case "$cmd" in
  *git*push*|*gh*merge*|*--any-branch*)
    # Any failure of the checker refuses the command.
    if ! why="$(python3 -I "$(dirname "${BASH_SOURCE[0]}")/guard-git.py" "$cmd" 2>&1)"; then deny "$why"; fi ;;
esac
exit 0
