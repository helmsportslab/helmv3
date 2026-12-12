#!/usr/bin/env bash
# Screenshot matrix on ONE simulator: routes x appearance x text size.
# Output: $HELM_OUT/shots/<route>__<appearance>__<size>.png
# shellcheck source=common.sh
. "$(dirname "${BASH_SOURCE[0]}")/common.sh"

step "shots"
init_out
UDID="$(sim_boot)"
BID="$(bundle_id)"
OUT="$HELM_OUT/shots"
rm -rf "$OUT"; mkdir -p "$OUT"

restore() {
  xcrun simctl ui "$UDID" appearance light >/dev/null 2>&1 || true
  xcrun simctl ui "$UDID" content_size large >/dev/null 2>&1 || true
  xcrun simctl status_bar "$UDID" clear >/dev/null 2>&1 || true
}
trap restore EXIT

# Same status bar every time, so diffs are about the app and not the clock.
xcrun simctl status_bar "$UDID" override --time "9:41" --batteryState charged --batteryLevel 100 \
  --cellularMode active --cellularBars 4 --wifiBars 3 >/dev/null 2>&1 || true

count=0
while IFS= read -r route; do
  slug="$(slugify "$route")"
  for appearance in $HELM_APPEARANCES; do
    xcrun simctl ui "$UDID" appearance "$appearance" >/dev/null
    for size in $HELM_CONTENT_SIZES; do
      xcrun simctl ui "$UDID" content_size "$size" >/dev/null
      xcrun simctl terminate "$UDID" "$BID" >/dev/null 2>&1 || true
      xcrun simctl launch "$UDID" "$BID" >/dev/null
      sleep 2
      xcrun simctl openurl "$UDID" "${HELM_BASE_URL}${route}" >/dev/null 2>&1 || true
      sleep "$HELM_SETTLE_SECS"
      f="$OUT/${slug}__${appearance}__${size}.png"
      xcrun simctl io "$UDID" screenshot --type=png "$f" >/dev/null 2>&1
      count=$((count + 1))
    done
  done
done < <(read_lines "$HELM_ROUTES_FILE")

if [ "$count" -eq 0 ]; then record shots fail "no routes in $HELM_ROUTES_FILE"; exit 1; fi
record shots ok "$count screenshots in $OUT"
