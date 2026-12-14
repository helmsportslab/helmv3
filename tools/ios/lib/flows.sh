#!/usr/bin/env bash
# Runs the Maestro flows in maestro/flows against the booted simulator. Writes JUnit to $HELM_OUT/flows.
# shellcheck source=common.sh
. "$(dirname "${BASH_SOURCE[0]}")/common.sh"

step "maestro flows"
init_out
have maestro || { record flows skip "maestro not installed (brew install maestro)"; exit 0; }
UDID="$(sim_boot)"
BID="$(bundle_id)"
FLOWS="${HELM_FLOWS_DIR:-$HELM_KIT_DIR/maestro/flows}"
OUT="$HELM_OUT/flows"
rm -rf "$OUT"; mkdir -p "$OUT"

set +e
APP_ID="$BID" maestro --device "$UDID" test "$FLOWS" \
  --format junit --output "$OUT/junit.xml" --test-output-dir "$OUT" -e APP_ID="$BID" \
  >"$OUT/maestro.log" 2>&1
rc=$?
set -e

if [ "$rc" -eq 0 ]; then
  record flows ok "all flows passed (junit: $OUT/junit.xml)"
else
  record flows fail "maestro exited $rc: $(tail -5 "$OUT/maestro.log" | tr '\n' ' ')"
  exit 1
fi
