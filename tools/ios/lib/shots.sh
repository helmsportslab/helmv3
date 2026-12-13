#!/usr/bin/env bash
# Screenshot matrix on ONE simulator: routes x appearance x text size, then each route once per accessibility setting.
# Output: $HELM_OUT/shots/<route>__<appearance>__<size>.png and <route>__a11y-<setting>.png
#
# Each screen is opened by launching the Debug app with HELM_TEST_PATH (ios/App/App/UITestLaunchValues.swift).
# With HELM_TEST_COOKIES_FILE (a session file from scripts/clubhouse/audit/session.mjs) the app is also signed in;
# that works only against a dev server on this Mac (helm-ios signed-in sets all of this up).
# shellcheck source=common.sh
. "$(dirname "${BASH_SOURCE[0]}")/common.sh"

step "shots"
init_out
UDID="$(sim_boot)"
BID="$(bundle_id)"
OUT="$HELM_OUT/shots"
rm -rf "$OUT"; mkdir -p "$OUT"

# Accessibility settings photographed in light mode at the default text size. Each needs the app relaunched.
#   increase-contrast     Settings > Accessibility > Display & Text Size > Increase Contrast
#   reduce-transparency   ... > Reduce Transparency (Clubhouse turns its glass solid)
#   bold-text             ... > Bold Text (Clubhouse steps its weights up)
HELM_A11Y_VARIANTS="${HELM_A11Y_VARIANTS-increase-contrast reduce-transparency bold-text}"

ax_write() { xcrun simctl spawn "$UDID" defaults write com.apple.Accessibility "$1" -bool "$2" >/dev/null 2>&1 || true; }
a11y_set() { # <setting> <on|off>
  local on=false; [ "$2" = on ] && on=true
  case "$1" in
    increase-contrast) xcrun simctl ui "$UDID" increase_contrast "$([ "$on" = true ] && echo enabled || echo disabled)" >/dev/null 2>&1 || true ;;
    reduce-transparency) ax_write EnhancedBackgroundContrastEnabled "$on" ;;
    bold-text) ax_write EnhancedTextLegibilityEnabled "$on" ;;
  esac
}

restore() {
  xcrun simctl ui "$UDID" appearance light >/dev/null 2>&1 || true
  xcrun simctl ui "$UDID" content_size large >/dev/null 2>&1 || true
  for v in $HELM_A11Y_VARIANTS; do a11y_set "$v" off; done
  xcrun simctl status_bar "$UDID" clear >/dev/null 2>&1 || true
}
trap restore EXIT

COOKIES=""
if [ -n "${HELM_TEST_COOKIES_FILE:-}" ]; then
  [ -f "$HELM_TEST_COOKIES_FILE" ] || die "no session file at $HELM_TEST_COOKIES_FILE"
  COOKIES="$(jq -c '[.cookies[] | {name, value, domain, path, secure, httpOnly, expires}]' "$HELM_TEST_COOKIES_FILE")"
fi

# Same status bar every time, so diffs are about the app and not the clock.
xcrun simctl status_bar "$UDID" override --time "9:41" --batteryState charged --batteryLevel 100 \
  --cellularMode active --cellularBars 4 --wifiBars 3 >/dev/null 2>&1 || true

# A screen counts as drawn when more than 2% of the area below the status bar differs from the top-left canvas
# colour. A blank web view (the app's canvas colour only) never passes, so it is reported instead of photographed
# as if it were the screen.
PAINT_TIMEOUT="${HELM_PAINT_TIMEOUT:-60}"
PROBE="$HELM_OUT/.paint-probe.png"
painted() { # <png>
  if [ -x "$HELM_VENV/bin/python" ]; then
    "$HELM_VENV/bin/python" -I - "$1" <<'PY'
import sys
from PIL import Image
im = Image.open(sys.argv[1]).convert("RGB")
w, h = im.size
im = im.crop((0, int(h * 0.08), w, h)).resize((w // 8, (h - int(h * 0.08)) // 8))
bg = im.getpixel((2, 2))
px = list(im.get_flattened_data() if hasattr(im, "get_flattened_data") else im.getdata())
off = sum(1 for p in px if max(abs(p[0] - bg[0]), abs(p[1] - bg[1]), abs(p[2] - bg[2])) > 16)
sys.exit(0 if off / len(px) > 0.02 else 1)
PY
  else
    [ "$(wc -c < "$1")" -gt 200000 ]  # no Pillow: a blank screen compresses to well under 200 KB
  fi
}

unpainted=()
open_route() { # <route>: launch there, wait until something is drawn, then let it settle
  xcrun simctl terminate "$UDID" "$BID" >/dev/null 2>&1 || true
  SIMCTL_CHILD_HELM_TEST_PATH="$1" SIMCTL_CHILD_HELM_TEST_COOKIES="$COOKIES" \
    xcrun simctl launch "$UDID" "$BID" >/dev/null
  local waited=0
  while [ "$waited" -lt "$PAINT_TIMEOUT" ]; do
    sleep 2; waited=$((waited + 2))
    xcrun simctl io "$UDID" screenshot --type=png "$PROBE" >/dev/null 2>&1 && painted "$PROBE" && break
  done
  sleep "$HELM_SETTLE_SECS"
}
# One screenshot of a route. Up to three tries: each waits for normal memory pressure and a warm, awake server first,
# and a try is thrown away if the local server restarted or was paused while it ran (the app would be showing the
# offline page) or nothing was drawn.
shoot() { # <route> <file>
  local try gen
  for try in 1 2 3; do
    wait_for_memory || { unpainted+=("$(basename "$2") (memory pressure never eased)"); count=$((count + 1)); return; }
    warm_route "$1" || say "warn: $1 did not answer on the local server"
    gen="$(server_generation)"
    open_route "$1"
    xcrun simctl io "$UDID" screenshot --type=png "$2" >/dev/null 2>&1
    if [ "$(server_generation)" = "$gen" ] && painted "$2"; then count=$((count + 1)); return; fi
    say "retaking $(basename "$2") (try $try: the server restarted or paused, or nothing was drawn)"
  done
  count=$((count + 1))
  unpainted+=("$(basename "$2")")
}

count=0
routes=()
while IFS= read -r route; do routes+=("$route"); done < <(read_lines "$HELM_ROUTES_FILE")
[ "${#routes[@]}" -gt 0 ] || { record shots fail "no routes in $HELM_ROUTES_FILE"; exit 1; }

for route in "${routes[@]}"; do
  slug="$(slugify "$route")"
  for appearance in $HELM_APPEARANCES; do
    xcrun simctl ui "$UDID" appearance "$appearance" >/dev/null
    for size in $HELM_CONTENT_SIZES; do
      xcrun simctl ui "$UDID" content_size "$size" >/dev/null
      shoot "$route" "$OUT/${slug}__${appearance}__${size}.png"
    done
  done
done

xcrun simctl ui "$UDID" appearance light >/dev/null
xcrun simctl ui "$UDID" content_size large >/dev/null
for v in $HELM_A11Y_VARIANTS; do
  a11y_set "$v" on
  for route in "${routes[@]}"; do
    shoot "$route" "$OUT/$(slugify "$route")__a11y-${v}.png"
  done
  a11y_set "$v" off
done

rm -f "$PROBE"
if [ "${#unpainted[@]}" -gt 0 ]; then
  record shots fail "${#unpainted[@]} of $count screenshots could not be taken cleanly (blank, or the server kept restarting): ${unpainted[*]:0:4}"
  exit 1
fi
record shots ok "$count screenshots of ${#routes[@]} screens in $OUT"
