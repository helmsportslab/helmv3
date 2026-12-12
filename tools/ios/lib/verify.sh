#!/usr/bin/env bash
# The whole loop, in order, with one report. This is what agents and CI run.
#   helm-ios verify            lint, build, shots, diff, flows, a11y, review
#   helm-ios verify --quick    lint, build, review (seconds, not minutes)
#   helm-ios verify --perf     everything plus a 20 s hitch trace
#   helm-ios verify --ci       same as default, but never prompts and writes artifacts for upload
# shellcheck source=common.sh
. "$(dirname "${BASH_SOURCE[0]}")/common.sh"

QUICK=0; PERF=0; CI=0
for a in "$@"; do
  case "$a" in --quick) QUICK=1 ;; --perf) PERF=1 ;; --ci) CI=1 ;; esac
done

reset_results
START="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
LIB="$HELM_KIT_DIR/lib"

run() { # run <script> [args]: continue after a failure so the report is complete
  local s="$1"; shift
  bash "$LIB/$s" "$@" || true
}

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
