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
set +e
xcodebuild test \
  -project "$HELM_REPO/$HELM_PROJECT" -scheme "$HELM_SCHEME" \
  -destination "id=$UDID" -derivedDataPath "$HELM_OUT/derived" \
  -only-testing:"$TARGET" -resultBundlePath "$RB" >"$HELM_OUT/a11y.log" 2>&1
rc=$?
set -e

summary="$(xcrun xcresulttool get test-results summary --path "$RB" 2>/dev/null || true)"
passed="$(printf '%s' "$summary" | jq -r '.passedTests // "?"' 2>/dev/null || echo '?')"
failed="$(printf '%s' "$summary" | jq -r '.failedTests // "?"' 2>/dev/null || echo '?')"
if [ "$rc" -eq 0 ]; then
  record a11y ok "audit passed ($passed tests)"
else
  record a11y fail "$failed failed; open $RB in Xcode, or read $HELM_OUT/a11y.log"
  exit 1
fi
