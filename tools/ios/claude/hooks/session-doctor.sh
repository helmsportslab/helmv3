#!/usr/bin/env bash
# SessionStart: give Claude a one-line environment status. Stdout becomes context.
set -uo pipefail
# iOS tooling exists only on a Mac; elsewhere (CI's Linux runners) say nothing and return at once.
[ "$(uname -s)" = "Darwin" ] || exit 0
root="${CLAUDE_PROJECT_DIR:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}"
bin="$root/tools/ios/bin/helm-ios"
[ -x "$bin" ] || exit 0
"$bin" doctor --brief 2>/dev/null || true
if [ -f "$root/.helm/ios/verify.json" ]; then
  jq -r '"last verify: " + (if .passed then "pass" else "FAIL" end) + " at " + .sha + " (" + .finished + ")"' "$root/.helm/ios/verify.json" 2>/dev/null || true
fi
exit 0
