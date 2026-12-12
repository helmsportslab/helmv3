#!/usr/bin/env bash
# PreToolUse(Bash): block shipping and pushing by an agent. Exit 2 sends the message back to Claude.
set -euo pipefail
input="$(cat)"
cmd="$(printf '%s' "$input" | jq -r '.tool_input.command // empty')"
[ -n "$cmd" ] || exit 0

deny() { printf 'Blocked: %s\nThis needs the person'"'"'s explicit go-ahead. Prepare it, show the exact command, and stop.\n' "$1" >&2; exit 2; }

case "$cmd" in
  *HELM_CONFIRM_RELEASE*)                deny "setting HELM_CONFIRM_RELEASE" ;;
  *"helm-ios release"*)
    case "$cmd" in *--dry-run*) exit 0 ;; esac
    deny "helm-ios release without --dry-run" ;;
  *"xcodebuild"*"-exportArchive"*)       deny "exporting an archive for upload" ;;
  *altool*|*"notarytool submit"*)        deny "uploading to Apple" ;;
  *"fastlane"*pilot*|*"fastlane"*deliver*|*"fastlane"*release*) deny "fastlane upload lane" ;;
  *"git push"*)                          deny "git push" ;;
  *"gh pr merge"*|*"gh release create"*) deny "merging or releasing" ;;
  *"vercel"*"--prod"*|*"vercel deploy"*) deny "production deploy" ;;
esac
exit 0
