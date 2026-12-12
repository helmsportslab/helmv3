#!/usr/bin/env bash
# Records an Instruments "Animation Hitches" trace of the running app and exports the hitch table.
#   HELM_PERF_DEVICE=<iPhone UDID> helm-ios perf [seconds]     default 20
# A real iPhone only: Instruments reports "Hitches is not supported on this platform" for the
# simulator. Open Helm on the phone first, then interact with it while the trace records.
# shellcheck source=common.sh
. "$(dirname "${BASH_SOURCE[0]}")/common.sh"

step "performance (hitches)"
init_out
SECS="${1:-20}"
if [ -z "${HELM_PERF_DEVICE:-}" ]; then
  record perf skip "needs a real iPhone: open Helm on it and set HELM_PERF_DEVICE to its UDID (xcrun xctrace list devices)"
  exit 0
fi
TRACE="$HELM_OUT/hitches.trace"
rm -rf "$TRACE"

set +e
xcrun xctrace record --template 'Animation Hitches' --device "$HELM_PERF_DEVICE" \
  --attach "${HELM_PERF_PROCESS:-Helm Sports Labs}" \
  --time-limit "${SECS}s" --output "$TRACE" >"$HELM_OUT/perf.log" 2>&1
rc=$?
set -e
[ "$rc" -eq 0 ] && [ -e "$TRACE" ] || { record perf fail "xctrace failed: $(tail -3 "$HELM_OUT/perf.log" | tr '\n' ' ')"; exit 1; }

# The table schema name can differ between Xcode versions, so list what the trace contains too.
xcrun xctrace export --input "$TRACE" --toc > "$HELM_OUT/perf-toc.xml" 2>/dev/null || true
xcrun xctrace export --input "$TRACE" --xpath '/trace-toc/run[1]/data/table[@schema="hitches"]' \
  > "$HELM_OUT/hitches.xml" 2>/dev/null || true

rows="$(grep -c '<row>' "$HELM_OUT/hitches.xml" 2>/dev/null || true)"
if [ ! -s "$HELM_OUT/hitches.xml" ]; then
  record perf warn "trace recorded ($TRACE) but the hitches table was not exported; open it in Instruments (schema list: perf-toc.xml)"
else
  budget="${HELM_MAX_HITCHES:-0}"
  if [ "${rows:-0}" -gt "$budget" ]; then
    record perf fail "${rows} hitches in ${SECS}s (budget $budget); open $TRACE in Instruments"; exit 1
  fi
  record perf ok "${rows:-0} hitches in ${SECS}s"
fi
