#!/usr/bin/env bash
# CI: choose the iPhone simulator for this runner and export HELM_SIM_NAME to later steps. With --boot, also boot it
# and wait until it is ready, so the stage that follows starts on a warm phone and its own budget is not spent booting.
# Runner images do not all carry the kit's default model: prefer iPhone 18 Pro, else the newest "Pro", else any iPhone.
set -euo pipefail

# The first simctl call on a fresh hosted Mac can wait minutes while the runtime images are mounted
# (actions/runner-images#15247). It gets two tries of LIST_WAIT seconds, with the simulator service restarted between
# them: in run 49149099531 one machine's first call never answered while its twin's answered in seconds.
# `bounded` (common.sh) ends the call and everything it started; a plain alarm left a child holding the output open.
# shellcheck source=../lib/common.sh
. "$(dirname "${BASH_SOURCE[0]}")/../lib/common.sh"
LIST_WAIT="${HELM_FIRST_LIST_WAIT:-300}"
list=""
for try in 1 2; do
  echo "listing simulators (try $try, up to ${LIST_WAIT}s)"
  t0="$(date +%s)"
  if list="$(bounded "$LIST_WAIT" xcrun simctl list devices available -j)"; then
    echo "listed in $(( $(date +%s) - t0 ))s"
    break
  fi
  list=""
  echo "the simulator service did not answer in ${LIST_WAIT}s"
  # Only on a CI machine: on a person's Mac this would also stop their own simulators.
  if [ "${GITHUB_ACTIONS:-}" = true ] || [ "${CIRCLECI:-}" = true ]; then
    echo "restarting the simulator service"
    killall -9 com.apple.CoreSimulator.CoreSimulatorService 2>/dev/null || true
    sleep 5
  fi
done
[ -n "$list" ] || { echo "the simulator service never answered"; exit 1; }
name="$(jq -r '[.devices | to_entries | sort_by(.key)[] | select(.key|test("iOS")) | .value[] | .name
  | select(startswith("iPhone"))]
  | if index("iPhone 18 Pro") then "iPhone 18 Pro" else ((map(select(endswith(" Pro"))) | last) // last // empty) end' \
  <<<"$list")"
[ -n "$name" ] || { echo "no iPhone simulator on this runner"; exit 1; }
echo "Using $name"
[ -n "${GITHUB_ENV:-}" ] && echo "HELM_SIM_NAME=$name" >> "$GITHUB_ENV"

if [ "${1:-}" = --boot ]; then
  export HELM_SIM_NAME="$name"
  start="$(date +%s)"
  HELM_BOOT_WAIT="${HELM_BOOT_WAIT_FIRST:-240}" sim_boot >/dev/null
  echo "booted $name in $(( $(date +%s) - start ))s; $(memory_pressure -Q 2>/dev/null | tail -1 || true)"
fi
