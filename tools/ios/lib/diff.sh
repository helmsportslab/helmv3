#!/usr/bin/env bash
# Visual regression: compare $HELM_OUT/shots with committed baselines.
#   helm-ios diff             compare; fail on drift above HELM_DIFF_MAX_PCT
#   helm-ios diff --update    accept the current shots as the new baselines
# shellcheck source=common.sh
. "$(dirname "${BASH_SOURCE[0]}")/common.sh"

step "visual diff"
init_out
SHOTS="$HELM_OUT/shots"
DIFFS="$HELM_OUT/diffs"
[ -d "$SHOTS" ] || die "no screenshots: run 'helm-ios shots' first"

if [ "${1:-}" = "--update" ]; then
  mkdir -p "$HELM_BASELINES"
  cp "$SHOTS"/*.png "$HELM_BASELINES"/
  record diff ok "baselines updated in $HELM_BASELINES ($(ls "$SHOTS"/*.png | wc -l | tr -d ' ') files); review and commit them"
  exit 0
fi

PY="$HELM_VENV/bin/python"
[ -x "$PY" ] || { record diff skip "no venv: run 'helm-ios setup'"; exit 0; }

mkdir -p "$DIFFS"; rm -f "$DIFFS"/*.png
mask_args=()
if [ -n "${HELM_DIFF_MASK:-}" ]; then
  IFS=';' read -r -a masks <<< "$HELM_DIFF_MASK"
  for m in "${masks[@]}"; do mask_args+=(--mask "$m"); done
fi

new=0; bad=0; good=0
details=""
for shot in "$SHOTS"/*.png; do
  name="$(basename "$shot")"
  base="$HELM_BASELINES/$name"
  if [ ! -f "$base" ]; then new=$((new + 1)); continue; fi
  res="$("$PY" "$HELM_KIT_DIR/tools/pngdiff.py" "$base" "$shot" --out "$DIFFS/$name" \
        --max-pct "$HELM_DIFF_MAX_PCT" --tol "$HELM_DIFF_CHANNEL_TOL" ${mask_args[@]+"${mask_args[@]}"} || true)"
  if [ "$(printf '%s' "$res" | jq -r '.pass')" = true ]; then
    good=$((good + 1)); rm -f "$DIFFS/$name"
  else
    bad=$((bad + 1))
    pct="$(printf '%s' "$res" | jq -r '.changed_pct // .reason // "error"')"
    details="$details $name=$pct"
  fi
done

if [ "$bad" -gt 0 ]; then
  record diff fail "$bad drifted ($details ); images in $DIFFS"
  exit 1
fi
if [ "$new" -gt 0 ] && [ "$good" -eq 0 ]; then
  record diff warn "$new screenshots have no baseline yet: review them, then run 'helm-ios diff --update'"
  exit 0
fi
record diff ok "$good match baselines; $new new without baseline"
