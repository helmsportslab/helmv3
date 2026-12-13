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
ensure_installed "$UDID" || { record shots fail "the app could not be installed on $HELM_SIM_NAME"; exit 1; }
OUT="$HELM_OUT/shots"
rm -rf "$OUT"; mkdir -p "$OUT"

# Accessibility settings photographed in light mode at the default text size. Each needs the app relaunched.
#   increase-contrast     Settings > Accessibility > Display & Text Size > Increase Contrast
#   reduce-transparency   ... > Reduce Transparency (Clubhouse turns its glass solid)
#   bold-text             ... > Bold Text (Clubhouse steps its weights up)
HELM_A11Y_VARIANTS="${HELM_A11Y_VARIANTS-increase-contrast reduce-transparency bold-text}"

ax_write() { bounded 30 xcrun simctl spawn "$UDID" defaults write com.apple.Accessibility "$1" -bool "$2" >/dev/null 2>&1 || true; }
a11y_set() { # <setting> <on|off>
  local on=false; [ "$2" = on ] && on=true
  case "$1" in
    increase-contrast) bounded 30 xcrun simctl ui "$UDID" increase_contrast "$([ "$on" = true ] && echo enabled || echo disabled)" >/dev/null 2>&1 || true ;;
    reduce-transparency) ax_write EnhancedBackgroundContrastEnabled "$on" ;;
    bold-text) ax_write EnhancedTextLegibilityEnabled "$on" ;;
  esac
}

restore() {
  bounded 30 xcrun simctl ui "$UDID" appearance light >/dev/null 2>&1 || true
  bounded 30 xcrun simctl ui "$UDID" content_size large >/dev/null 2>&1 || true
  for v in $HELM_A11Y_VARIANTS; do a11y_set "$v" off; done
  bounded 30 xcrun simctl status_bar "$UDID" clear >/dev/null 2>&1 || true
}
trap restore EXIT

COOKIES=""
if [ -n "${HELM_TEST_COOKIES_FILE:-}" ]; then
  [ -f "$HELM_TEST_COOKIES_FILE" ] || die "no session file at $HELM_TEST_COOKIES_FILE"
  COOKIES="$(jq -c '[.cookies[] | {name, value, domain, path, secure, httpOnly, expires}]' "$HELM_TEST_COOKIES_FILE")"
fi

# Same status bar every time, so diffs are about the app and not the clock.
bounded 30 xcrun simctl status_bar "$UDID" override --time "9:41" --batteryState charged --batteryLevel 100 \
  --cellularMode active --cellularBars 4 --wifiBars 3 >/dev/null 2>&1 || true

# A screen counts as drawn when more than 2% of the area below the status bar differs from the top-left canvas
# colour. A blank web view (the app's canvas colour only) never passes, so it is reported instead of photographed
# as if it were the screen.
PAINT_TIMEOUT="${HELM_PAINT_TIMEOUT:-60}"
# Limits on one launch and one screenshot call. GitHub's standard runner is several times slower than a person's Mac:
# in run 49133338931 a launch took over 30 s and a screenshot over 20 s, so CI raises these.
LAUNCH_WAIT="${HELM_LAUNCH_WAIT:-30}"
SHOT_WAIT="${HELM_SHOT_WAIT:-20}"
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
# Every simulator call below is bounded: on a starved runner one `simctl` call can hang until the step is killed,
# and a killed step leaves no result. 60 s is far beyond what a launch or a screenshot takes on a healthy machine.
open_route() { # <route>: launch there, wait until something is drawn, then let it settle
  bounded "$LAUNCH_WAIT" xcrun simctl terminate "$UDID" "$BID" >/dev/null 2>&1 || true
  SIMCTL_CHILD_HELM_TEST_PATH="$1" SIMCTL_CHILD_HELM_TEST_COOKIES="$COOKIES" \
    bounded "$LAUNCH_WAIT" xcrun simctl launch "$UDID" "$BID" >/dev/null || say "warn: launching the app at $1 did not finish"
  # By the clock, not by counting sleeps: a slow screenshot call is time too, and counting only the 2 s sleeps let one
  # screen run far past PAINT_TIMEOUT on a starved runner (run 49124251396 took its step to 12 minutes this way).
  local deadline=$(( $(date +%s) + PAINT_TIMEOUT ))
  while [ "$(date +%s)" -lt "$deadline" ]; do
    sleep 2
    bounded "$SHOT_WAIT" xcrun simctl io "$UDID" screenshot --type=png "$PROBE" >/dev/null 2>&1 && painted "$PROBE" && break
  done
  sleep "$HELM_SETTLE_SECS"
}
# One screenshot of a route. Up to three tries: each waits for normal memory pressure and a warm, awake server first,
# and a try is thrown away if the local server restarted or was paused while it ran (the app would be showing the
# offline page) or nothing was drawn.
shoot() { # <route> <file>
  local try gen
  for try in 1 2 3; do
    [ "$try" -gt 1 ] && check_progress
    wait_for_memory || { unpainted+=("$(basename "$2") (memory pressure never eased)"); count=$((count + 1)); return; }
    warm_route "$1" || say "warn: $1 did not answer on the local server"
    gen="$(server_generation)"
    open_route "$1"
    bounded "$SHOT_WAIT" xcrun simctl io "$UDID" screenshot --type=png "$2" >/dev/null 2>&1 || say "warn: the screenshot call for $(basename "$2") did not finish"
    if [ "$(server_generation)" = "$gen" ] && [ -s "$2" ] && painted "$2"; then
      count=$((count + 1)); say "shot $(basename "$2") at $(elapsed)s"; return
    fi
    say "retaking $(basename "$2") (try $try: the server restarted or paused, or nothing was drawn)"
  done
  count=$((count + 1))
  unpainted+=("$(basename "$2")")
}

count=0
routes=()
while IFS= read -r route; do routes+=("$route"); done < <(read_lines "$HELM_ROUTES_FILE")
[ "${#routes[@]}" -gt 0 ] || { record shots fail "no routes in $HELM_ROUTES_FILE"; exit 1; }

# HELM_SHOTS_BUDGET (seconds, 0 = none): stop and report once the matrix has taken this long, so a slow machine ends
# in a result that says how far it got instead of a step timeout that says nothing. CI sets it below its step limit.
SHOTS_BUDGET="${HELM_SHOTS_BUDGET:-0}"
T0="$(date +%s)"
elapsed() { echo $(( $(date +%s) - T0 )); }
total=$(( ${#routes[@]} * $(wc -w <<<"$HELM_APPEARANCES") * $(wc -w <<<"$HELM_CONTENT_SIZES") \
  + ${#routes[@]} * $(wc -w <<<"$HELM_A11Y_VARIANTS") ))
sim_ui() { bounded 60 xcrun simctl ui "$UDID" "$@" >/dev/null || say "warn: simctl ui $* did not finish"; }
# Called before each screenshot. Ends the stage with a fail when the budget is spent, or when the very first screen
# could not be drawn in three tries: every later screen would wait out the same timeouts.
check_progress() {
  if [ "$count" -eq 1 ] && [ "${#unpainted[@]}" -eq 1 ]; then
    record shots fail "the first screen never drew (${unpainted[0]}) after $(elapsed)s; stopped before the other $((total - 1)) (simulator '$(sim_state "$UDID" || true)')"
    exit 1
  fi
  if [ "$SHOTS_BUDGET" -gt 0 ] && [ "$(elapsed)" -ge "$SHOTS_BUDGET" ]; then
    record shots fail "stopped at the ${SHOTS_BUDGET}s budget with $count of $total screenshots taken (${#unpainted[@]} not drawn${unpainted[0]:+: ${unpainted[*]:0:3}})"
    exit 1
  fi
}
say "taking $total screenshots$([ "$SHOTS_BUDGET" -gt 0 ] && echo " (budget ${SHOTS_BUDGET}s)")"

for route in "${routes[@]}"; do
  slug="$(slugify "$route")"
  for appearance in $HELM_APPEARANCES; do
    sim_ui appearance "$appearance"
    for size in $HELM_CONTENT_SIZES; do
      sim_ui content_size "$size"
      check_progress
      shoot "$route" "$OUT/${slug}__${appearance}__${size}.png"
    done
  done
done

sim_ui appearance light
sim_ui content_size large
for v in $HELM_A11Y_VARIANTS; do
  a11y_set "$v" on
  for route in "${routes[@]}"; do
    check_progress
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
