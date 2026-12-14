#!/usr/bin/env bash
# PreToolUse(Edit|Write|MultiEdit): keep agents out of files that should not be hand-edited.
set -euo pipefail
input="$(cat)"
f="$(printf '%s' "$input" | jq -r '.tool_input.file_path // empty')"
[ -n "$f" ] || exit 0

deny() { printf 'Blocked: %s\n' "$1" >&2; exit 2; }

case "$f" in
  *.xcodeproj/project.pbxproj) deny "do not hand-edit project.pbxproj; change the project through Xcode (MCP) or ask the person" ;;
  *.p8|*.p12|*.mobileprovision|*AuthKey_*) deny "signing material is never edited or created by an agent" ;;
  */.env|*/.env.*|.env|.env.*) deny "env files hold secrets; ask the person" ;;
  */ios/visual-baselines/*) deny "baselines change only through 'helm-ios diff --update' after a person approves the new screenshots" ;;
esac
exit 0
