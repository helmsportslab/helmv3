#!/usr/bin/env bash
# Runs the XCUITest accessibility audit (performAccessibilityAudit) on the simulator.
# Needs the HelmUITests target (ticket H-004). Skips with a note when it is missing.
# shellcheck source=common.sh
. "$(dirname "${BASH_SOURCE[0]}")/common.sh"

step "accessibility audit"
init_out
have xcodebuild || die "xcodebuild not found"
TARGET="${HELM_UITEST_TARGET:-HelmUITests}"

if ! xcodebuild -list -project "$HELM_REPO/$HELM_PROJECT" -json 2>/dev/null | jq -e --arg t "$TARGET" '.project.targets|index($t)' >/dev/null; then
  record a11y skip "no $TARGET target yet (add it in Xcode, then copy uitests/HelmAuditUITests.swift into it)"
  exit 0
fi

UDID="$(sim_boot)"
RB="$HELM_OUT/a11y.xcresult"
rm -rf "$RB"
HELM_STEP_NAME=a11y use_server_url || exit 1
wait_for_memory || { record a11y fail "memory pressure did not ease; audit not started"; exit 1; }

# The test audits each screen in HELM_TEST_PATHS (comma-separated; default: the start page), signed in when
# HELM_TEST_COOKIES_FILE names a session. xcodebuild hands TEST_RUNNER_* variables to the test without the prefix.
export TEST_RUNNER_HELM_TEST_PATHS="${HELM_TEST_PATHS:-}"
TEST_RUNNER_HELM_TEST_COOKIES=""
if [ -n "${HELM_TEST_COOKIES_FILE:-}" ]; then
  TEST_RUNNER_HELM_TEST_COOKIES="$(jq -c '[.cookies[] | {name, value, domain, path, secure, httpOnly, expires}]' "$HELM_TEST_COOKIES_FILE")"
fi
export TEST_RUNNER_HELM_TEST_COOKIES

# HELM_A11Y_TIMEOUT (seconds, default none): stop the audit and report it, instead of being killed by an outer limit
# with nothing said. CI sets it just under the step's limit: on 13 Dec 2026 the step hit its 10 minutes silently.
A11Y_TIMEOUT="${HELM_A11Y_TIMEOUT:-0}"
TIMED_OUT="$HELM_OUT/.a11y-timed-out"
rm -f "$TIMED_OUT"

set +e
# One simulator, not one clone per test class: parallel testing boots extra copies of the phone (about 5 GB each),
# which on a 16 GB Mac is memory pressure and a paused server mid-audit.
xcodebuild test \
  -project "$HELM_REPO/$HELM_PROJECT" -scheme "$HELM_SCHEME" \
  -destination "id=$UDID" -derivedDataPath "$HELM_OUT/derived" \
  -parallel-testing-enabled NO -maximum-concurrent-test-simulator-destinations 1 \
  -only-testing:"$TARGET" -resultBundlePath "$RB" >"$HELM_OUT/a11y.log" 2>&1 &
xpid=$!
wd=""
if [ "$A11Y_TIMEOUT" -gt 0 ] 2>/dev/null; then
  ( sleep "$A11Y_TIMEOUT"; touch "$TIMED_OUT"; kill -TERM "$xpid" 2>/dev/null; sleep 20; kill -KILL "$xpid" 2>/dev/null ) &
  wd=$!
fi
wait "$xpid"
rc=$?
if [ -n "$wd" ]; then { pkill -P "$wd"; kill "$wd"; wait "$wd"; } 2>/dev/null; fi
set -e

if [ -f "$TIMED_OUT" ]; then
  rm -f "$TIMED_OUT"
  say "the audit did not finish in ${A11Y_TIMEOUT}s; the end of $HELM_OUT/a11y.log:"
  tail -40 "$HELM_OUT/a11y.log" 2>/dev/null || true
  record a11y fail "did not finish in ${A11Y_TIMEOUT}s (simulator '$(sim_state "$UDID")'); the end of a11y.log is in the step log"
  exit 1
fi

summary="$(xcrun xcresulttool get test-results summary --path "$RB" 2>/dev/null || true)"
passed="$(printf '%s' "$summary" | jq -r '.passedTests // "?"' 2>/dev/null || echo '?')"
failed="$(printf '%s' "$summary" | jq -r '.failedTests // "?"' 2>/dev/null || echo '?')"
first_error="$(grep -m1 -E ' error: ' "$HELM_OUT/a11y.log" 2>/dev/null | sed -E 's/^.*error: //' | cut -c1-160 || true)"
# One line per audit issue (HelmAuditUITests prints them: kind | element | frame), counted.
ISSUES="$HELM_OUT/a11y-issues.txt"
grep -h 'HELM-AUDIT: ' "$HELM_OUT/a11y.log" 2>/dev/null | sed -E 's/^.*HELM-AUDIT: //' | sort | uniq -c | sort -rn >"$ISSUES" || true
issues="$(awk '$2 != "ignored" {n += $1} END {print n + 0}' "$ISSUES")"

if [ "$rc" -eq 0 ]; then
  record a11y ok "audit passed ($passed tests)"
elif [ -n "$first_error" ] && { [ "$failed" = "?" ] || [ "$failed" = "0" ]; }; then
  record a11y fail "UI tests did not build: $first_error (see $HELM_OUT/a11y.log)"
  exit 1
else
  record a11y fail "$failed failed, $issues audit issues listed in $ISSUES; details in $RB or $HELM_OUT/a11y.log"
  exit 1
fi
