#!/usr/bin/env bash
# CI: choose the iPhone simulator for this runner and export HELM_SIM_NAME to later steps. With --boot, also boot it
# and wait until it is ready, so the stage that follows starts on a warm phone and its own budget is not spent booting.
# Runner images do not all carry the kit's default model: prefer iPhone 18 Pro, else the newest "Pro", else any iPhone.
set -euo pipefail

# The first simctl call on a fresh hosted Mac can wait minutes while the runtime images are mounted
# (actions/runner-images#15247), so it gets a generous limit of its own.
list="$(perl -e 'alarm 300; exec @ARGV' xcrun simctl list devices available -j)"
name="$(jq -r '[.devices | to_entries | sort_by(.key)[] | select(.key|test("iOS")) | .value[] | .name
  | select(startswith("iPhone"))]
  | if index("iPhone 18 Pro") then "iPhone 18 Pro" else ((map(select(endswith(" Pro"))) | last) // last // empty) end' \
  <<<"$list")"
[ -n "$name" ] || { echo "no iPhone simulator on this runner"; exit 1; }
echo "Using $name"
[ -n "${GITHUB_ENV:-}" ] && echo "HELM_SIM_NAME=$name" >> "$GITHUB_ENV"

if [ "${1:-}" = --boot ]; then
  export HELM_SIM_NAME="$name"
  # shellcheck source=../lib/common.sh
  . "$(dirname "${BASH_SOURCE[0]}")/../lib/common.sh"
  start="$(date +%s)"
  HELM_BOOT_WAIT="${HELM_BOOT_WAIT_FIRST:-240}" sim_boot >/dev/null
  echo "booted $name in $(( $(date +%s) - start ))s; $(memory_pressure -Q 2>/dev/null | tail -1 || true)"
fi
