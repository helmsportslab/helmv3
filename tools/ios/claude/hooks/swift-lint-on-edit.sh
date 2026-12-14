#!/usr/bin/env bash
# PostToolUse(Edit|Write|MultiEdit): lint a Swift file right after it changes. Exit 2 feeds findings back to Claude.
set -euo pipefail
input="$(cat)"
f="$(printf '%s' "$input" | jq -r '.tool_input.file_path // empty')"
case "$f" in *.swift) ;; *) exit 0 ;; esac
[ -f "$f" ] || exit 0

out=""
if command -v swiftlint >/dev/null 2>&1; then
  # Run from the repo root, as `helm-ios lint` does, so nested .swiftlint.yml files apply. (--path was removed in 0.5x.)
  root="${CLAUDE_PROJECT_DIR:-$(git -C "$(dirname "$f")" rev-parse --show-toplevel 2>/dev/null || dirname "$f")}"
  out+="$(cd "$root" && swiftlint lint --quiet "$f" 2>&1 || true)"
fi
if command -v swift-format >/dev/null 2>&1; then
  out+="$(swift-format lint --strict "$f" 2>&1 || true)"
fi
if [ -n "${out//[[:space:]]/}" ]; then
  printf 'Lint findings in %s:\n%s\nFix these before moving on.\n' "$f" "$out" >&2
  exit 2
fi
exit 0
