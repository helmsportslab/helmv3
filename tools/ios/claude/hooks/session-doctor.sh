#!/usr/bin/env bash
# SessionStart: give Claude a one-line environment status. Stdout becomes context.
set -uo pipefail
root="${CLAUDE_PROJECT_DIR:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}"
bin="$root/tools/ios/bin/helm-ios"
[ -x "$bin" ] || exit 0
"$bin" doctor --brief 2>/dev/null || true
if [ -f "$root/.helm/ios/verify.json" ]; then
  jq -r '"last verify: " + (if .passed then "pass" else "FAIL" end) + " at " + .sha + " (" + .finished + ")"' "$root/.helm/ios/verify.json" 2>/dev/null || true
fi
exit 0
