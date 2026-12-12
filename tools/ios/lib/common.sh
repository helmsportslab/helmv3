#!/usr/bin/env bash
# Shared helpers for helm-ios. Source this file; do not execute it.
# shellcheck shell=bash

set -euo pipefail

HELM_KIT_DIR="${HELM_KIT_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
HELM_REPO="${HELM_REPO:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}"

# Config layering: kit defaults, then repo-local overrides (.helm-ios.env), then the environment.
# Environment variables set by the caller always win.
_helm_load_env() {
  local f line key
  for f in "$HELM_KIT_DIR/helm-ios.env" "$HELM_REPO/.helm-ios.env"; do
    [ -f "$f" ] || continue
    while IFS= read -r line || [ -n "$line" ]; do
      case "$line" in ''|'#'*) continue ;; esac
      key="${line%%=*}"
      # keep anything the caller already exported
      if [ -z "${!key+x}" ]; then
        # shellcheck disable=SC2163
        export "$line"
      fi
    done < "$f"
  done
}
_helm_load_env

HELM_PROJECT="${HELM_PROJECT:-ios/App/App.xcodeproj}"
HELM_SCHEME="${HELM_SCHEME:-App}"
HELM_SIM_NAME="${HELM_SIM_NAME:-iPhone 18 Pro}"
HELM_OUT="${HELM_OUT:-$HELM_REPO/.helm/ios}"
HELM_BASE_URL="${HELM_BASE_URL:-https://helmsportslabs.com}"
HELM_ROUTES_FILE="${HELM_ROUTES_FILE:-$HELM_KIT_DIR/config/routes.txt}"
HELM_BASELINES="${HELM_BASELINES:-$HELM_REPO/ios/visual-baselines}"
HELM_SETTLE_SECS="${HELM_SETTLE_SECS:-4}"
HELM_APPEARANCES="${HELM_APPEARANCES:-light dark}"
HELM_CONTENT_SIZES="${HELM_CONTENT_SIZES:-large accessibility-extra-extra-extra-large}"
HELM_DIFF_MAX_PCT="${HELM_DIFF_MAX_PCT:-0.5}"
HELM_DIFF_CHANNEL_TOL="${HELM_DIFF_CHANNEL_TOL:-12}"
HELM_MAX_LINT_WARNINGS="${HELM_MAX_LINT_WARNINGS:-0}"
HELM_MIN_XCODE_MAJOR="${HELM_MIN_XCODE_MAJOR:-26}"
HELM_VENV="${HELM_VENV:-$HELM_REPO/.helm/venv}"

RESULTS_FILE="$HELM_OUT/results.jsonl"

if [ -t 1 ]; then
  C_OK=$'\033[32m'; C_WARN=$'\033[33m'; C_FAIL=$'\033[31m'; C_DIM=$'\033[2m'; C_OFF=$'\033[0m'
else
  C_OK=''; C_WARN=''; C_FAIL=''; C_DIM=''; C_OFF=''
fi

say()  { printf '%s\n' "$*"; }
step() { printf '\n%s== %s%s\n' "$C_DIM" "$*" "$C_OFF"; }
die()  { printf '%sFAIL%s %s\n' "$C_FAIL" "$C_OFF" "$*" >&2; exit 1; }

init_out() { mkdir -p "$HELM_OUT"; }

# record <name> <ok|warn|fail|skip|info> <detail>
# Appends one JSON line to results.jsonl and prints a status line.
record() {
  local name="$1" status="$2" detail="${3:-}"
  init_out
  jq -nc --arg n "$name" --arg s "$status" --arg d "$detail" \
    '{name:$n,status:$s,detail:$d}' >> "$RESULTS_FILE"
  case "$status" in
    ok)   printf '%s ok %s  %s  %s%s%s\n'   "$C_OK" "$C_OFF" "$name" "$C_DIM" "$detail" "$C_OFF" ;;
    warn) printf '%swarn%s  %s  %s%s%s\n'   "$C_WARN" "$C_OFF" "$name" "$C_DIM" "$detail" "$C_OFF" ;;
    fail) printf '%sFAIL%s  %s  %s\n'       "$C_FAIL" "$C_OFF" "$name" "$detail" ;;
    skip) printf '%sskip%s  %s  %s%s%s\n'   "$C_DIM" "$C_OFF" "$name" "$C_DIM" "$detail" "$C_OFF" ;;
    *)    printf '      %s  %s\n' "$name" "$detail" ;;
  esac
}

reset_results() { init_out; : > "$RESULTS_FILE"; }

# Number of results with a given status in the current run.
count_status() { [ -f "$RESULTS_FILE" ] && jq -sr --arg s "$1" '[.[]|select(.status==$s)]|length' "$RESULTS_FILE" || echo 0; }

have() { command -v "$1" >/dev/null 2>&1; }

# Simulator helpers ---------------------------------------------------------

# Newest available simulator with the configured name.
sim_udid() {
  xcrun simctl list devices available -j 2>/dev/null | jq -r --arg n "$HELM_SIM_NAME" '
    [.devices | to_entries | sort_by(.key)[] | select(.key|test("iOS")) | .value[] | select(.name==$n)] | last | .udid // empty'
}

# Boots (if needed), waits for readiness, prints the UDID.
sim_boot() {
  local u
  u="$(sim_udid)"
  [ -n "$u" ] || die "no available simulator named '$HELM_SIM_NAME' (run: xcrun simctl list devices available)"
  xcrun simctl bootstatus "$u" -b >/dev/null 2>&1 || true
  printf '%s' "$u"
}

bundle_id() {
  [ -f "$HELM_OUT/bundle_id" ] || die "no build yet: run 'helm-ios build' first"
  cat "$HELM_OUT/bundle_id"
}

git_sha() { git -C "$HELM_REPO" rev-parse --short=12 HEAD 2>/dev/null || echo unknown; }

# Reads non-comment, non-empty lines from a file.
read_lines() { grep -vE '^[[:space:]]*(#|$)' "$1" 2>/dev/null || true; }

slugify() { printf '%s' "$1" | sed -E 's#^/##; s#[^A-Za-z0-9]+#-#g; s#-+$##; s#^$#root#'; }

# Version number helper: major component of "Xcode 27.2" style strings.
major_of() { printf '%s' "$1" | grep -Eo '[0-9]+' | head -1; }
