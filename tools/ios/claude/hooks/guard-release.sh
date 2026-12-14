#!/usr/bin/env bash
# PreToolUse(Bash): block shipping by an agent. Exit 2 sends the message back to Claude.
# Pushes and merges are limited, not blocked: guard-git.py says which.
set -euo pipefail
input="$(cat)"
cmd="$(printf '%s' "$input" | jq -r '.tool_input.command // empty')"
[ -n "$cmd" ] || exit 0

deny() { printf 'Blocked: %s\nThis needs the person'"'"'s explicit go-ahead. Prepare it, show the exact command, and stop.\n' "$1" >&2; exit 2; }

case "$cmd" in
  *HELM_CONFIRM_RELEASE*)                deny "setting HELM_CONFIRM_RELEASE" ;;
  *"helm-ios release"*)
    # No early exit: a dry run must not excuse the rest of the command line.
    case "$cmd" in *--dry-run*) ;; *) deny "helm-ios release without --dry-run" ;; esac ;;
  *"xcodebuild"*"-exportArchive"*)       deny "exporting an archive for upload" ;;
  *altool*|*"notarytool submit"*)        deny "uploading to Apple" ;;
  *"fastlane"*pilot*|*"fastlane"*deliver*|*"fastlane"*release*) deny "fastlane upload lane" ;;
  *"gh release create"*)                 deny "releasing" ;;
  *"vercel"*"--prod"*|*"vercel deploy"*) deny "production deploy" ;;
esac
# A case statement stops at its first match, so pushes and merges get their own.
case "$cmd" in
  *git*push*|*gh*merge*|*--any-branch*)
    # Any failure of the checker refuses the command.
    if ! why="$(python3 -I "$(dirname "${BASH_SOURCE[0]}")/guard-git.py" "$cmd" 2>&1)"; then deny "$why"; fi ;;
esac
exit 0
