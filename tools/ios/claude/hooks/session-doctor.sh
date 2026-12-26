#!/usr/bin/env bash
# SessionStart: one line on the iPhone tools, for a session that works on the
# iPhone app. Stdout becomes context.
#
# Everyone else gets nothing, at once: the check takes about 4 seconds, and its
# "last verify: FAIL" from another branch, days old, read like a fault in every
# session (owner review, 2026-12-22). iPhone work means a branch named for it, or
# a changed file under the paths below.
set -uo pipefail
# iOS tooling exists only on a Mac; elsewhere (CI's Linux runners) say nothing and return at once.
[ "${HELM_DOCTOR_UNAME:-$(uname -s)}" = "Darwin" ] || exit 0
root="${CLAUDE_PROJECT_DIR:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}"
bin="$root/tools/ios/bin/helm-ios"
[ -x "$bin" ] || exit 0

ios_work() {
  # A detached HEAD prints nothing here and falls through to the file check.
  git -C "$root" branch --show-current 2>/dev/null |
    grep -qiE '(^|[/_-])(ios|iphone|native|capacitor|testflight|widgets?)([/_-]|$)' && return 0
  {
    git -C "$root" diff --name-only origin/main...HEAD 2>/dev/null
    git -C "$root" status --porcelain 2>/dev/null | cut -c4-
  } | grep -qE '^"?(ios/|tools/ios/|src/lib/native/|capacitor\.config\.)'
}
ios_work || exit 0

"$bin" doctor --brief 2>/dev/null || true
# The last verify counts only for the commit it ran on.
verify="$root/.helm/ios/verify.json"
if [ -f "$verify" ]; then
  sha=$(jq -r '.sha // ""' "$verify" 2>/dev/null)
  head=$(git -C "$root" rev-parse HEAD 2>/dev/null)
  if [ -n "$sha" ] && [ -n "$head" ] && [ "${head#"$sha"}" != "$head" ]; then
    jq -r '"last verify: " + (if .passed then "pass" else "FAIL" end) + " at " + .sha + " (" + .finished + ")"' "$verify" 2>/dev/null || true
  fi
fi
exit 0
