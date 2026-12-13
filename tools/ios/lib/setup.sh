#!/usr/bin/env bash
# Creates .helm/venv with Pillow for the visual diff. Idempotent.
# shellcheck source=common.sh
. "$(dirname "${BASH_SOURCE[0]}")/common.sh"

step "setup"
have python3 || die "python3 not found"
if [ ! -x "$HELM_VENV/bin/python" ]; then
  python3 -m venv "$HELM_VENV"
fi
"$HELM_VENV/bin/python" -m pip install --quiet --disable-pip-version-check pillow
"$HELM_VENV/bin/python" -c 'import PIL; print("Pillow", PIL.__version__)'
mkdir -p "$HELM_OUT"
if ! grep -qs '^\.helm/' "$HELM_REPO/.gitignore" 2>/dev/null; then
  say "note: add '.helm/' to $HELM_REPO/.gitignore (install.sh does this)"
fi
