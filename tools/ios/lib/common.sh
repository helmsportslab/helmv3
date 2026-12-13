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
# bounded <seconds> <command...>: runs the command in its own process group and, if it is still going after
# <seconds>, kills the whole group with SIGKILL and returns 142. macOS has no `timeout` of its own. An earlier version
# only sent SIGALRM, and on 13 Dec 2026 (run 49084229846) a `simctl list` outlived it and took the step to its limit;
# SIGKILL cannot be ignored, and killing the group also ends children that would hold an output pipe open.
# Ctrl-C or TERM to the caller is passed on to the group.
bounded() {
  local s="$1"; shift
  perl -e '
    my $t = shift @ARGV;
    my $pid = fork() // die "bounded: fork: $!\n";
    if ($pid == 0) { setpgrp(0, 0); exec @ARGV or do { print STDERR "bounded: $ARGV[0]: $!\n"; exit 127 } }
    for my $sig (qw(INT TERM HUP)) { $SIG{$sig} = sub { kill "KILL", -$pid; exit 130 } }
    $SIG{ALRM} = sub { kill "KILL", -$pid; waitpid($pid, 0); exit 142 };
    alarm $t;
    waitpid($pid, 0);
    exit(($? & 127) ? 128 + ($? & 127) : $? >> 8);
  ' "$s" "$@"
}

# On a hosted CI machine (GitHub Actions or CircleCI), never on a person's Mac. Not $CI: verify.sh uses that name
# for its own --ci flag (0 or 1), which hid GitHub's CI=true from these helpers in run 49124251396.
on_ci_machine() { [ "${GITHUB_ACTIONS:-}" = true ] || [ "${CIRCLECI:-}" = true ]; }

# CI machine only: what is using the runner's memory, printed as a stage starts. The 13 Dec runs went
# from 77% free before the build to 28-33% after it, and the simulator service then stopped answering.
ci_memory_report() {
  on_ci_machine || return 0
  say "memory: $(memory_pressure -Q 2>/dev/null | tail -1 || echo unknown); largest processes:"
  ps -axo rss=,comm= 2>/dev/null | sort -nr 2>/dev/null | head -8 | awk '{ $1 = sprintf("%6.0f MB", $1 / 1024); print "  " $0 }' || true
}

# CI machine only: hand back what the build left running before a stage that needs the simulator. Xcode's build service,
# SourceKit and the compilers stay resident after `xcodebuild` returns; the next xcodebuild starts its own.
ci_free_memory() {
  on_ci_machine || return 0
  local p
  for p in XCBBuildService SWBBuildService SourceKitService swift-frontend clang ibtoold; do
    pkill -9 -x "$p" 2>/dev/null || true
  done
  # No `purge`: it writes the whole disk cache out, which can stall a small VM with a simulator running. Run 49142178822's
  # screenshot and audit machines both went silent at the start of the stage, where it ran, until the job limit; the split
  # jobs keep over half the memory free without it.
}

# CI machine only: restart a simulator service that has stopped answering. It is relaunched on the next simctl call. Not done
# on a person's Mac, where it would also stop their own simulators.
ci_restart_sim_service() {
  on_ci_machine || return 0
  say "restarting the simulator service" >&2
  killall -9 com.apple.CoreSimulator.CoreSimulatorService 2>/dev/null || true
  sleep 5
}

# Up to SIM_LIST_TRIES (default 3) tries of HELM_SIM_LIST_WAIT (default 60) seconds each: right after a build, on a runner with little memory left, one
# `simctl list` took longer than 30 s (run 49081369994) and the stage reported a missing simulator that was there.
# Returns 1, printing nothing, when the simulator service never answered; prints nothing and returns 0 when it
# answered and has no simulator by that name.
sim_udid() {
  local j try
  for ((try = 1; try <= ${SIM_LIST_TRIES:-3}; try++)); do
    if j="$(bounded "${HELM_SIM_LIST_WAIT:-60}" xcrun simctl list devices available -j 2>/dev/null)"; then
      jq -r --arg n "$HELM_SIM_NAME" '
        [.devices | to_entries | sort_by(.key)[] | select(.key|test("iOS")) | .value[] | select(.name==$n)] | last | .udid // empty' <<<"$j"
      return 0
    fi
    say "the simulator service did not answer 'simctl list' (try $try)" >&2
    [ "$try" -lt "${SIM_LIST_TRIES:-3}" ] && ci_restart_sim_service
  done
  return 1
}

# A simulator's state by UDID: Booted, Shutdown, Booting, Shutting Down, or empty when it is gone.
sim_state() {
  bounded 60 xcrun simctl list devices -j 2>/dev/null | jq -r --arg u "$1" '[.devices[][] | select(.udid==$u) | .state] | first // empty'
}

# Boots (if needed), waits for readiness, prints the UDID. Fails unless the simulator really is Booted: on GitHub's
# hosted Mac (13 Dec 2026) `bootstatus -b` returned with the phone still Shutdown, and the screenshot stage then
# stopped at its first `simctl ui` without reporting anything.
# Each wait is bounded (HELM_BOOT_WAIT seconds, default 180): `bootstatus -b` has no timeout of its own, and on a
# starved runner it can wait until the step is killed, which leaves no result and no clue.
sim_boot() {
  local u state="" try wait="${HELM_BOOT_WAIT:-180}"
  u="$(sim_udid)" || die "the simulator service did not answer 'simctl list' in three tries of 60s ($(memory_pressure -Q 2>/dev/null | tail -1 || echo 'memory unknown'))"
  [ -n "$u" ] || die "no available simulator named '$HELM_SIM_NAME' (run: xcrun simctl list devices available)"
  for try in 1 2 3; do
    bounded "$wait" xcrun simctl bootstatus "$u" -b >/dev/null 2>&1 \
      || say "simulator '$HELM_SIM_NAME': boot try $try did not report ready within ${wait}s" >&2
    # `|| true`: under `set -e` a state read that runs out of time would otherwise end the script here, silently, before
    # the next try or the message below (run 49152611931's screenshot machine, exit 142 with nothing printed).
    state="$(sim_state "$u" || true)"
    if [ "$state" = Booted ]; then printf '%s' "$u"; return 0; fi
    say "simulator '$HELM_SIM_NAME' is '${state:-missing}' after boot try $try; booting it again" >&2
    bounded 60 xcrun simctl boot "$u" >/dev/null 2>&1 || true
    sleep 5
  done
  die "simulator '$HELM_SIM_NAME' would not boot (state: '${state:-missing}'; $(memory_pressure -Q 2>/dev/null | tail -1 || echo 'memory unknown'))"
}

# The app the last build produced (not the UI tests' -Runner.app, which build-for-testing puts beside it).
built_app() {
  find "$HELM_OUT/derived/Build/Products" -maxdepth 2 -name '*.app' -path '*iphonesimulator*' ! -name '*-Runner.app' \
    2>/dev/null | head -1
}

# Installs the built app on <udid> unless it is there already: on CI the build ran on another machine.
ensure_installed() { # <udid>
  local bid app
  bid="$(bundle_id)"
  bounded 30 xcrun simctl get_app_container "$1" "$bid" >/dev/null 2>&1 && return 0
  app="$(built_app)"
  [ -n "$app" ] || { say "no built app under $HELM_OUT/derived to install" >&2; return 1; }
  say "installing $(basename "$app") on $HELM_SIM_NAME" >&2
  bounded 180 xcrun simctl install "$1" "$app"
}

bundle_id() {
  [ -f "$HELM_OUT/bundle_id" ] || die "no build yet: run 'helm-ios build' first"
  cat "$HELM_OUT/bundle_id"
}

git_sha() { git -C "$HELM_REPO" rev-parse --short=12 HEAD 2>/dev/null || echo unknown; }

# Reads non-comment, non-empty lines from a file.
# HELM_SERVER_URL (a dev server on this Mac) without `cap sync`: point the bundled config at it until this script
# exits, then put the tracked file back (src/test/lib/capacitor-config.test.ts requires it to name production).
use_server_url() {
  [ -n "${HELM_SERVER_URL:-}" ] && [ "${HELM_CAP_SYNC:-0}" != 1 ] || return 0
  local json="$HELM_REPO/ios/App/App/capacitor.config.json" host
  grep -Eq '^http://(localhost|127\.0\.0\.1)(:[0-9]+)?/' <<<"$HELM_SERVER_URL" \
    || { record "${HELM_STEP_NAME:-build}" fail "HELM_SERVER_URL must be http://127.0.0.1:<port>/... or http://localhost:<port>/..."; return 1; }
  cp "$json" "$HELM_OUT/capacitor.config.json.tracked"
  # shellcheck disable=SC2064
  trap "cp '$HELM_OUT/capacitor.config.json.tracked' '$json'" EXIT
  host="$(printf '%s' "$HELM_SERVER_URL" | sed -E 's#^http://([^:/]+).*#\1#')"
  jq --arg url "$HELM_SERVER_URL" --arg host "$host" \
    '.server.url = $url | .server.cleartext = true | .server.allowNavigation = ((.server.allowNavigation // []) + [$host] | unique)' \
    "$HELM_OUT/capacitor.config.json.tracked" > "$json"
  say "building against $HELM_SERVER_URL (the tracked config is restored afterwards)"
}

read_lines() { grep -vE '^[[:space:]]*(#|$)' "$1" 2>/dev/null || true; }

slugify() { printf '%s' "$1" | sed -E 's#^/##; s#[^A-Za-z0-9]+#-#g; s#-+$##; s#^$#root#'; }

# Version number helper: major component of "Xcode 27.2" style strings.
major_of() { printf '%s' "$1" | grep -Eo '[0-9]+' | head -1; }

# Memory pressure on this Mac. helm-memguard (~/.local/bin/helm-memguard.sh) writes ~/.helm-gates/PAUSE while macOS
# reports pressure and pauses (SIGSTOP) the largest dev server; a screen opened then loads against a frozen server and
# shows the offline page. Wait for normal pressure before each screen instead. HELM_MEMORY_WAIT caps it (seconds).
memory_ok() { [ ! -f "${HELM_GATES_DIR:-$HOME/.helm-gates}/PAUSE" ]; }
wait_for_memory() {
  local waited=0 limit="${HELM_MEMORY_WAIT:-600}"
  memory_ok && return 0
  say "memory pressure: waiting for it to ease before going on (up to ${limit}s)"
  while ! memory_ok; do
    [ "$waited" -ge "$limit" ] && return 1
    sleep 5; waited=$((waited + 5))
  done
}

# The local server's generation: changes when the guarded `next dev` restarts (HELM_SERVER_LOG) or a process of it is
# paused. A screenshot taken across a change may show the offline page, so it is taken again.
server_generation() {
  local restarts=0 stopped=0
  [ -n "${HELM_SERVER_LOG:-}" ] && [ -f "$HELM_SERVER_LOG" ] \
    && restarts="$(grep -c 'restarting next dev' "$HELM_SERVER_LOG" 2>/dev/null || true)"
  [ -n "$(ps -axo stat=,command= | grep -E 'next-server|next dev' | grep -v grep | awk '$1 ~ /T/')" ] && stopped=1
  memory_ok || stopped=1
  printf '%s-%s' "${restarts:-0}" "$stopped"
}

# Load a route on the local server with the session's cookie and wait for an answer, so the app opens a page that is
# compiled and a server that is awake. No-op without HELM_WARM_BASE.
warm_route() { # <route>
  [ -n "${HELM_WARM_BASE:-}" ] || return 0
  local code
  for _ in 1 2 3; do
    code="$(curl -s -o /dev/null -m 180 -w '%{http_code}' ${HELM_WARM_COOKIE:+-H "Cookie: $HELM_WARM_COOKIE"} \
      "$HELM_WARM_BASE$1" 2>/dev/null || true)"
    case "$code" in 2*|3*) return 0 ;; esac
    sleep 5
  done
  return 1
}
