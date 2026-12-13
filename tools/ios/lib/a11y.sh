#!/usr/bin/env bash
# Runs the XCUITest accessibility audit (performAccessibilityAudit) on the simulator.
# Needs the HelmUITests target (ticket H-004). Skips with a note when it is missing.
# shellcheck source=common.sh
. "$(dirname "${BASH_SOURCE[0]}")/common.sh"

step "accessibility audit"
init_out
have xcodebuild || die "xcodebuild not found"
TARGET="${HELM_UITEST_TARGET:-HelmUITests}"

# HELM_A11Y_TIMEOUT (seconds, default none): the whole stage's budget, setup included. Past it the audit is stopped
# and reported, instead of being killed by an outer limit with nothing said. CI sets it just under the step's limit:
# on 13 Dec 2026 the step hit its 10 minutes silently twice, the second time before the test had even started
# (run 49081369994), because the clock then began only at `xcodebuild test`.
A11Y_TIMEOUT="${HELM_A11Y_TIMEOUT:-0}"
T0="$(date +%s)"
elapsed() { echo $(( $(date +%s) - T0 )); }

say "audit: looking for the $TARGET target"
# Read from the project file with plutil, not `xcodebuild -list`: that starts Xcode's build system and resolves the
# Swift packages, and on a runner short of memory it did not answer in 120 s (run 49084229846).
targets="$(plutil -convert json -o - "$HELM_REPO/$HELM_PROJECT/project.pbxproj" 2>/dev/null \
  | jq -r '.objects[] | select(.isa == "PBXNativeTarget") | .name' 2>/dev/null || true)"
if [ -z "$targets" ]; then
  record a11y fail "could not read the targets from $HELM_PROJECT/project.pbxproj; audit not started"
  exit 1
fi
if ! grep -qxF "$TARGET" <<<"$targets"; then
  record a11y skip "no $TARGET target yet (add it in Xcode, then copy uitests/HelmAuditUITests.swift into it)"
  exit 0
fi

say "audit: target found at $(elapsed)s; readying the simulator"
UDID="$(sim_boot)"
say "audit: simulator ready at $(elapsed)s"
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

TIMED_OUT="$HELM_OUT/.a11y-timed-out"
rm -f "$TIMED_OUT"

left=0
if [ "$A11Y_TIMEOUT" -gt 0 ] 2>/dev/null; then
  left=$(( A11Y_TIMEOUT - $(elapsed) ))
  if [ "$left" -lt 60 ]; then
    record a11y fail "setup took $(elapsed)s of the ${A11Y_TIMEOUT}s budget; audit not started (simulator '$(sim_state "$UDID" || true)')"
    exit 1
  fi
fi
say "audit: running the tests at $(elapsed)s$([ "$left" -gt 0 ] && echo ", ${left}s left")"

set +e
# One simulator, not one clone per test class: parallel testing boots extra copies of the phone (about 5 GB each),
# which on a 16 GB Mac is memory pressure and a paused server mid-audit.
# With HELM_BUILD_FOR_TESTING=1 the build stage (on CI, another machine) already built the UI tests: run them from its
# .xctestrun without building anything here. Otherwise build and test in one go.
XCTESTRUN=""
[ "${HELM_BUILD_FOR_TESTING:-0}" = 1 ] && XCTESTRUN="$(find "$HELM_OUT/derived/Build/Products" -maxdepth 1 -name '*.xctestrun' 2>/dev/null | head -1)"
if [ -n "$XCTESTRUN" ]; then
  cmd=(xcodebuild test-without-building -xctestrun "$XCTESTRUN" -destination "id=$UDID")
else
  cmd=(xcodebuild test -project "$HELM_REPO/$HELM_PROJECT" -scheme "$HELM_SCHEME" -destination "id=$UDID"
    -derivedDataPath "$HELM_OUT/derived")
fi
# One retry of a failed test: on a slow runner XCTest can fail to end the app between two tests ("Failed to terminate
# com.helmsportslabs.golfhelm", run 49152611931), which fails the next test before it starts. A real audit issue fails
# both tries and still fails the step.
cmd+=(-parallel-testing-enabled NO -maximum-concurrent-test-simulator-destinations 1 -only-testing:"$TARGET"
  -retry-tests-on-failure -test-iterations 2 -resultBundlePath "$RB")
# With a budget, `bounded` ends xcodebuild and everything it started with SIGKILL when the time is up. A polite TERM
# took xcodebuild almost a minute to act on in run 49133338931, and the step then ran past its limit.
if [ "$left" -gt 0 ]; then
  bounded "$left" "${cmd[@]}" </dev/null >"$HELM_OUT/a11y.log" 2>&1
else
  "${cmd[@]}" </dev/null >"$HELM_OUT/a11y.log" 2>&1
fi
rc=$?
set -e
[ "$rc" -eq 142 ] && touch "$TIMED_OUT"

if [ -f "$TIMED_OUT" ]; then
  rm -f "$TIMED_OUT"
  say "the audit did not finish in its ${A11Y_TIMEOUT}s budget; the end of $HELM_OUT/a11y.log:"
  tail -40 "$HELM_OUT/a11y.log" 2>/dev/null || true
  record a11y fail "did not finish in its ${A11Y_TIMEOUT}s budget, setup included; the end of a11y.log is in the step log"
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
