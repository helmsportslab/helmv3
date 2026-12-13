#!/usr/bin/env bash
# The whole loop, in order, with one report. This is what agents and CI run.
#   helm-ios verify            lint, build, shots, diff, flows, a11y, review
#   helm-ios verify --quick    lint, build, review (seconds, not minutes)
#   helm-ios verify --perf     everything plus a 20 s hitch trace
#   helm-ios verify --ci       same as default, but never prompts and writes artifacts for upload
#   helm-ios verify --ci --stage <lint|build|shots|diff|flows|a11y|report>
#                              one part of the default loop, so CI runs each as its own step: when a hosted runner
#                              starves and drops off (12 Dec 2026, four runs) GitHub drops the job's log, but the step
#                              list still says where it stopped. `lint` starts the results; `report` writes the report.
# shellcheck source=common.sh
. "$(dirname "${BASH_SOURCE[0]}")/common.sh"

QUICK=0; PERF=0; CI=0; STAGE=""
while [ $# -gt 0 ]; do
  case "$1" in
    --quick) QUICK=1 ;; --perf) PERF=1 ;; --ci) CI=1 ;;
    --stage) STAGE="${2:-}"; [ $# -gt 1 ] && shift ;;
  esac
  shift
done
LIB="$HELM_KIT_DIR/lib"

results_count() { [ -f "$RESULTS_FILE" ] && wc -l < "$RESULTS_FILE" | tr -d ' ' || echo 0; }

# run <script> [args]: continue after a failure so the report is complete. A script that stops with an error before
# recording anything (a `set -e` exit, a `die`) is recorded as a fail under its own name, so it can't vanish from the
# report and leave it reading PASS.
run() {
  local s="$1"; shift
  local before rc=0
  before="$(results_count)"
  bash "$LIB/$s" "$@" || rc=$?
  if [ "$rc" -ne 0 ] && [ "$(results_count)" = "$before" ]; then
    record "${s%.sh}" fail "stopped with exit code $rc before reporting a result (see the step log)"
  fi
  return 0
}

# Every stage the default loop runs reports under its own name. In --stage mode the report checks they all did: a
# step that timed out, or a runner that was lost, leaves no result, and that is a fail, not a pass.
STAGE_NAMES="lint build shots diff flows a11y"

if [ -n "$STAGE" ]; then
  init_out
  # What the machine has as the stage starts: the evidence a starved runner otherwise takes with it.
  say "stage $STAGE: $(memory_pressure -Q 2>/dev/null | tail -1 || true)"
  case "$STAGE" in shots|diff|flows|a11y) ci_free_memory ;; esac
  ci_memory_report
  # Not in the report stage: after a stage is killed the simulator service can stop answering, and the report must
  # still be written (run 49074689839 overran its report step and left no report).
  if [ "$STAGE" != report ]; then
    sim_u="$(SIM_LIST_TRIES=1 sim_udid 2>/dev/null || true)"
    [ -n "$sim_u" ] && say "stage $STAGE: simulator '$HELM_SIM_NAME' is '$(sim_state "$sim_u" || true)'"
  fi
  built="$HELM_OUT/.build-ok"
  case "$STAGE" in
    lint)
      reset_results; rm -f "$built"
      date -u +%Y-%m-%dT%H:%M:%SZ > "$HELM_OUT/.verify-start"
      if ! bash "$LIB/doctor.sh" --brief >/dev/null; then
        say "doctor found blocking problems"
        bash "$LIB/doctor.sh" || true
        [ "$CI" -eq 1 ] && die "environment not ready; fix the failures above"
      fi
      reset_results
      run lint.sh; run review.sh ;;
    build)
      before="$(results_count)"; rc=0
      bash "$LIB/build.sh" || rc=$?
      if [ "$rc" -eq 0 ]; then touch "$built"
      elif [ "$(results_count)" = "$before" ]; then record build fail "stopped with exit code $rc before reporting a result (see the step log)"; fi ;;
    shots|diff|flows|a11y)
      if [ -f "$built" ]; then run "$STAGE.sh"; else record "$STAGE" skip "build failed"; fi ;;
    report)
      for s in $STAGE_NAMES; do
        jq -se --arg n "$s" 'any(.[]; .name == $n)' "$RESULTS_FILE" >/dev/null 2>&1 \
          || record "$s" fail "no result: the step did not finish (it timed out, or the runner was lost)"
      done ;;
    *) die "unknown stage: $STAGE (lint, build, shots, diff, flows, a11y or report)" ;;
  esac
  [ "$STAGE" = report ] || exit 0
  START="$(cat "$HELM_OUT/.verify-start" 2>/dev/null || date -u +%Y-%m-%dT%H:%M:%SZ)"
else
reset_results
START="$(date -u +%Y-%m-%dT%H:%M:%SZ)"

if ! bash "$LIB/doctor.sh" --brief >/dev/null; then
  say "doctor found blocking problems"
  bash "$LIB/doctor.sh" || true
  [ "$CI" -eq 1 ] && die "environment not ready; fix the failures above"
fi
reset_results   # doctor wrote to results.jsonl; the report is about the verify steps

run lint.sh
run review.sh
if [ "$QUICK" -eq 0 ]; then
  if bash "$LIB/build.sh"; then
    run shots.sh
    run diff.sh
    run flows.sh
    run a11y.sh
    [ "$PERF" -eq 1 ] && run perf.sh 20
  else
    record shots skip "build failed"
  fi
else
  bash "$LIB/build.sh" || true
fi
fi

END="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
fails="$(count_status fail)"; warns="$(count_status warn)"; oks="$(count_status ok)"
SHA="$(git_sha)"
dirty="$(git -C "$HELM_REPO" status --porcelain 2>/dev/null | wc -l | tr -d ' ')"

jq -s --arg sha "$SHA" --arg s "$START" --arg e "$END" --argjson dirty "$dirty" \
  --argjson f "$fails" --argjson w "$warns" --argjson o "$oks" \
  '{sha:$sha,dirty_files:$dirty,started:$s,finished:$e,passed:($f==0),ok:$o,warn:$w,fail:$f,results:.}' \
  "$RESULTS_FILE" > "$HELM_OUT/verify.json"

{
  echo "# Helm iOS verify"
  echo
  echo "Commit \`$SHA\` ($dirty uncommitted files), $START to $END."
  echo "Result: **$([ "$fails" -eq 0 ] && echo PASS || echo FAIL)** ($oks ok, $warns warn, $fails fail)"
  echo
  echo "| Check | Status | Detail |"
  echo "| --- | --- | --- |"
  jq -r '.[] | "| \(.name) | \(.status) | \(.detail|gsub("\\|";"/")) |"' <(jq -s . "$RESULTS_FILE")
  echo
  [ -d "$HELM_OUT/diffs" ] && ls "$HELM_OUT/diffs"/*.png >/dev/null 2>&1 && echo "Visual diffs: \`$HELM_OUT/diffs\`"
} > "$HELM_OUT/report.md"

step "report"
cat "$HELM_OUT/report.md"
[ "$fails" -eq 0 ]
