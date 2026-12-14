#!/usr/bin/env bash
# Builds the app for the simulator, installs and launches it.
# HELM_BUILD_FOR_TESTING=1 (CI): `build-for-testing` for any simulator instead, which also builds the UI test bundle
# and its .xctestrun, and boots nothing. CI then hands the products to fresh machines for the screenshots and the
# audit, so the simulator never starts on a machine still holding the compiler's memory (the standard hosted Mac has
# 7 GB, and on 13 Dec the simulator service stopped answering after every build).
# cap sync rewrites tracked files under ios/, so it runs only with HELM_CAP_SYNC=1.
# shellcheck source=common.sh
. "$(dirname "${BASH_SOURCE[0]}")/common.sh"

step "build"
init_out
have xcodebuild || die "xcodebuild not found (this runs on a Mac with Xcode)"

FOR_TESTING="${HELM_BUILD_FOR_TESTING:-0}"
if [ "$FOR_TESTING" = 1 ]; then
  DEST="generic/platform=iOS Simulator"; ACTION=build-for-testing
else
  UDID="$(sim_boot)"; DEST="id=$UDID"; ACTION=build
fi
DD="$HELM_OUT/derived"
RB="$HELM_OUT/build.xcresult"
LOG="$HELM_OUT/build.log"
rm -rf "$RB"

# A clean install's plugins fetch Capacitor from GitHub while the app uses the copy in node_modules,
# and SwiftPM refuses two. `cap update` rewrites the plugin manifests and leaves tracked files alone.
# `cap sync` also copies web assets and config over tracked files, so it is opt-in.
if [ -x "$HELM_REPO/node_modules/.bin/cap" ]; then
  if [ "${HELM_CAP_SYNC:-0}" = 1 ]; then cap_task=sync; else cap_task=update; fi
  say "cap $cap_task ios"
  # capacitor.config.ts takes a local dev server from CAP_SERVER_URL.
  ( cd "$HELM_REPO" && CAP_SERVER_URL="${HELM_SERVER_URL:-}" node_modules/.bin/cap "$cap_task" ios ) >"$HELM_OUT/cap-sync.log" 2>&1 \
    || { tail -20 "$HELM_OUT/cap-sync.log"; record build fail "cap $cap_task failed (see cap-sync.log)"; exit 1; }
fi

fmt() { if have xcbeautify; then xcbeautify --quiet; else cat; fi; }

use_server_url || exit 1

set +e
xcodebuild \
  -project "$HELM_REPO/$HELM_PROJECT" \
  -scheme "$HELM_SCHEME" \
  -configuration Debug \
  -destination "$DEST" \
  -derivedDataPath "$DD" \
  -resultBundlePath "$RB" \
  "$ACTION" 2>&1 | tee "$LOG" | fmt
rc=${PIPESTATUS[0]}
set -e

warnings="$(grep -c 'warning:' "$LOG" || true)"
if [ "$rc" -ne 0 ]; then
  record build fail "xcodebuild exited $rc; errors: $(grep -m5 'error:' "$LOG" | tr '\n' ' ')"
  exit 1
fi

APP="$(built_app)"
[ -n "$APP" ] || { record build fail "no .app produced"; exit 1; }
BID="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$APP/Info.plist")"
printf '%s' "$BID" > "$HELM_OUT/bundle_id"

if [ "$FOR_TESTING" = 1 ]; then
  [ -n "$(find "$DD/Build/Products" -maxdepth 1 -name '*.xctestrun' | head -1)" ] \
    || { record build fail "build-for-testing produced no .xctestrun (is the UI test target in the scheme's test action?)"; exit 1; }
  record build ok "$BID and its UI tests built for the simulator; $warnings compiler warnings"
  exit 0
fi

bounded 180 xcrun simctl install "$UDID" "$APP" \
  || { record build fail "installing the app on $HELM_SIM_NAME did not finish in 180s"; exit 1; }
bounded 60 xcrun simctl launch --terminate-running-process "$UDID" "$BID" >/dev/null \
  || { record build fail "launching the app on $HELM_SIM_NAME did not finish in 60s"; exit 1; }
record build ok "$BID built and launched on $HELM_SIM_NAME; $warnings compiler warnings"
