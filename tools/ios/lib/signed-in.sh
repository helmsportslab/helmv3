#!/usr/bin/env bash
# Signed-in pass: the Debug app on a local server (a production build) that talks to STAGING, signed in as a demo account, then
# screenshots and the accessibility audit of the main screens. Production is never used.
#
#   helm-ios signed-in [--role player|coach] [--keep-server]
#
# The server environment and demo sessions come from scripts/clubhouse/audit (signed-in.mjs, session.mjs): env files are
# blanked, only staging keys reach the server, no password is typed, read or printed. A server already answering
# on HELM_DEV_PORT is reused and left running. Output: .helm/ios-signed-in/<role>/ (report, shots, a11y).
# shellcheck source=common.sh
. "$(dirname "${BASH_SOURCE[0]}")/common.sh"

role=player keep=0
while [ $# -gt 0 ]; do
  case "$1" in
    --role) role="$2"; shift 2 ;;
    --keep-server) keep=1; shift ;;
    *) die "unknown option $1" ;;
  esac
done
case "$role" in player|coach) ;; *) die "--role must be player or coach" ;; esac

PORT="${HELM_DEV_PORT:-3200}"
BASE="http://127.0.0.1:$PORT"
# Each role has its own screens, output and baselines.
routes_default="$HELM_KIT_DIR/config/routes-signed-in.txt"
[ "$role" = coach ] && routes_default="$HELM_KIT_DIR/config/routes-signed-in-coach.txt"
export HELM_OUT="$HELM_REPO/.helm/ios-signed-in/$role"
export HELM_BASELINES="${HELM_SIGNED_IN_BASELINES:-$HELM_REPO/ios/visual-baselines/signed-in/$role}"
export HELM_ROUTES_FILE="${HELM_SIGNED_IN_ROUTES:-$routes_default}"
export HELM_SERVER_URL="$BASE/golf/dashboard"
SESSION="$HELM_REPO/.auth/ios-$role.json"
RESULTS_FILE="$HELM_OUT/results.jsonl"
reset_results

step "signed-in: staging server on $BASE"
up() { curl -s -o /dev/null -m 5 -w '%{http_code}' "$BASE/golf/login" 2>/dev/null | grep -Eq '^(200|30[0-9])$'; }
server_pid=""
stop_server() {
  [ -n "$server_pid" ] && [ "$keep" = 0 ] && kill -TERM -- "-$server_pid" 2>/dev/null || true
}
trap stop_server EXIT
trap 'exit 143' TERM INT  # so a stopped run still stops its server
if up; then
  say "reusing the server already on $BASE"
else
  # Own process group, so stopping it also stops the server. A production build against staging
  # (lib/staging-server.mjs; reused until HELM_REBUILD=1), not `next dev`: webpack's dev server reached 5 GB on one
  # screen, which next to the simulator on a 16 GB Mac is memory pressure and a paused server. The build runs with the
  # simulator shut down; HELM_SIGNED_IN_SERVER=dev still runs the audit's dev server (capped at 3 GB).
  if [ "${HELM_SIGNED_IN_SERVER:-build}" = dev ]; then
    server_cmd=(node scripts/clubhouse/audit/signed-in.mjs --no-claude --port "$PORT")
    export HELM_DEV_MAX_GB="${HELM_DEV_MAX_GB:-3}"
  else
    server_cmd=(node "$HELM_KIT_DIR/lib/staging-server.mjs" "$HELM_REPO" "$PORT")
    [ "${HELM_REBUILD:-0}" = 1 ] && server_cmd+=(--rebuild)
    sim_u="$(sim_udid)" || true; [ -n "$sim_u" ] && xcrun simctl shutdown "$sim_u" >/dev/null 2>&1 || true  # the kit's simulator only
  fi
  export HELM_SERVER_LOG="$HELM_OUT/server.log"
  wait_for_memory || { record signed-in fail "memory pressure did not ease; not starting the server"; exit 1; }
  ( cd "$HELM_REPO" && exec perl -e 'setpgrp(0,0); exec @ARGV' "${server_cmd[@]}" ) >"$HELM_OUT/server.log" 2>&1 &
  server_pid=$!
  for _ in $(seq 1 600); do up && break; kill -0 "$server_pid" 2>/dev/null || break; sleep 2; done
  up || { tail -20 "$HELM_OUT/server.log"; record signed-in fail "staging server did not come up (see server.log)"; exit 1; }
fi

step "signed-in: demo $role session"
( cd "$HELM_REPO" && node scripts/clubhouse/audit/session.mjs --role "$role" --base "$BASE" \
    --out ".auth/ios-$role.json" --verify none ) >"$HELM_OUT/session.log" 2>&1 \
  || { tail -5 "$HELM_OUT/session.log"; record signed-in fail "could not sign in the demo $role (see session.log)"; exit 1; }
record signed-in ok "demo $role on $BASE (staging)"
export HELM_TEST_COOKIES_FILE="$SESSION"

# shots.sh and the audit load each screen on the server with this cookie just before the app opens it (warm_route).
HELM_WARM_COOKIE="$(jq -r '[.cookies[] | "\(.name)=\(.value)"] | join("; ")' "$SESSION")"
export HELM_WARM_BASE="$BASE" HELM_WARM_COOKIE

# The app is built after the server is up, so the web build and xcodebuild never run at the same time.
bash "$HELM_KIT_DIR/lib/build.sh" || exit 1

paths="$(read_lines "$HELM_ROUTES_FILE" | paste -sd, -)"
rc=0
bash "$HELM_KIT_DIR/lib/shots.sh" || rc=1
# The same shots, a folder per screen with each file named by its setting and a captioned sheet per screen, to review.
"$HELM_VENV/bin/python" -I "$HELM_KIT_DIR/lib/label_shots.py" "$HELM_OUT/shots" "$HELM_ROUTES_FILE" "$HELM_OUT/screens" "$role" \
  || say "could not label the screenshots (needs the kit's Python: helm-ios setup)"
bash "$HELM_KIT_DIR/lib/diff.sh" || true
HELM_TEST_PATHS="$paths" bash "$HELM_KIT_DIR/lib/a11y.sh" || rc=1

step "report"
{
  echo "# Helm iOS signed-in pass ($role, staging)"
  echo
  echo "| check | status | detail |"
  echo "| --- | --- | --- |"
  jq -r '"| \(.name) | \(.status) | \(.detail) |"' "$RESULTS_FILE"
  echo
  echo "Shots: $HELM_OUT/shots. Open them and look: a green row is not a design review."
} > "$HELM_OUT/report.md"
cat "$HELM_OUT/report.md"
exit "$rc"
