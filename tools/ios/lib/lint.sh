#!/usr/bin/env bash
# Lints the native Swift code. Fails when warnings exceed HELM_MAX_LINT_WARNINGS or any error exists.
# shellcheck source=common.sh
. "$(dirname "${BASH_SOURCE[0]}")/common.sh"

step "lint"
init_out
SWIFT_DIR="${HELM_SWIFT_DIR:-$HELM_REPO/ios/App/App}"
[ -d "$SWIFT_DIR" ] || { record lint skip "no Swift directory at $SWIFT_DIR"; exit 0; }
# The app's Swift plus the UI test target, when it exists.
SWIFT_DIRS=("$SWIFT_DIR")
UITEST_DIR="${HELM_UITEST_DIR:-$HELM_REPO/ios/App/HelmUITests}"
[ -d "$UITEST_DIR" ] && SWIFT_DIRS+=("$UITEST_DIR")

status=ok
detail=""

if have swiftlint; then
  json="$(cd "$HELM_REPO" && swiftlint lint --quiet --reporter json "${SWIFT_DIRS[@]}" 2>/dev/null || true)"
  errs="$(printf '%s' "${json:-[]}" | jq '[.[]|select(.severity=="Error")]|length' 2>/dev/null || echo 0)"
  warns="$(printf '%s' "${json:-[]}" | jq '[.[]|select(.severity=="Warning")]|length' 2>/dev/null || echo 0)"
  printf '%s' "${json:-[]}" > "$HELM_OUT/swiftlint.json"
  detail="swiftlint: $errs errors, $warns warnings"
  if [ "$errs" -gt 0 ] || [ "$warns" -gt "$HELM_MAX_LINT_WARNINGS" ]; then status=fail; fi
else
  detail="swiftlint not installed"; status=warn
fi

fmt_cmd=""
if have swift-format; then fmt_cmd="swift-format"; elif have xcrun && xcrun --find swift-format >/dev/null 2>&1; then fmt_cmd="xcrun swift-format"; fi
if [ -n "$fmt_cmd" ]; then
  # shellcheck disable=SC2086
  if ! $fmt_cmd lint --recursive --strict "${SWIFT_DIRS[@]}" >"$HELM_OUT/swift-format.txt" 2>&1; then
    n="$(wc -l < "$HELM_OUT/swift-format.txt" | tr -d ' ')"
    detail="$detail; swift-format: $n findings (see swift-format.txt)"
    status=fail
  else
    detail="$detail; swift-format clean"
  fi
fi

record lint "$status" "$detail"
[ "$status" != fail ]
