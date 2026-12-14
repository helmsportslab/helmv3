#!/usr/bin/env bash
# Archive, export and upload to TestFlight. Human-gated by design.
#   helm-ios release --dry-run     checks every precondition, builds nothing, uploads nothing
#   HELM_CONFIRM_RELEASE=yes helm-ios release
# Agents must not set HELM_CONFIRM_RELEASE. The Claude hook blocks it, and AGENTS.md forbids shipping unasked.
# shellcheck source=common.sh
. "$(dirname "${BASH_SOURCE[0]}")/common.sh"

DRY=0
for a in "$@"; do [ "$a" = "--dry-run" ] && DRY=1; done

step "release"
init_out

problems=()
add() { problems+=("$1"); }

if [ "$DRY" -eq 0 ] && [ "${HELM_CONFIRM_RELEASE:-}" != "yes" ]; then
  die "refusing to upload without a person's go-ahead. Run: HELM_CONFIRM_RELEASE=yes helm-ios release"
fi

# Gate 1: a passing verify for exactly this commit, less than a day old.
VJ="$HELM_OUT/verify.json"
if [ ! -f "$VJ" ]; then add "no verify.json: run 'helm-ios verify'"
else
  [ "$(jq -r .passed "$VJ")" = true ] || add "last verify failed"
  [ "$(jq -r .sha "$VJ")" = "$(git_sha)" ] || add "verify ran on $(jq -r .sha "$VJ"), HEAD is $(git_sha)"
  [ "$(jq -r .dirty_files "$VJ")" = 0 ] || add "verify ran with uncommitted changes"
  age=$(( $(date +%s) - $(date -u -j -f '%Y-%m-%dT%H:%M:%SZ' "$(jq -r .finished "$VJ")" +%s 2>/dev/null || date -u -d "$(jq -r .finished "$VJ")" +%s) ))
  [ "$age" -lt 86400 ] || add "verify is older than 24 hours"
fi

# Gate 2: clean tree on a pushed branch.
[ -z "$(git -C "$HELM_REPO" status --porcelain)" ] || add "working tree has uncommitted changes"

# Gate 3: credentials exist (never printed).
KEY="${ASC_KEY_PATH:-}"; KEY="${KEY/#\~/$HOME}"
[ -n "${ASC_KEY_ID:-}" ] || add "ASC_KEY_ID not set"
[ -n "${ASC_ISSUER_ID:-}" ] || add "ASC_ISSUER_ID not set"
[ -n "$KEY" ] && [ -f "$KEY" ] || add "ASC_KEY_PATH missing or not a file"

if [ "${#problems[@]}" -gt 0 ]; then
  for p in "${problems[@]}"; do record "release-gate" fail "$p"; done
  exit 1
fi
record release-gate ok "verify passed for $(git_sha), key present"
[ "$DRY" -eq 1 ] && { say "dry run: stopping before archive"; exit 0; }

TEAM="${HELM_TEAM_ID:-$(xcodebuild -project "$HELM_REPO/$HELM_PROJECT" -scheme "$HELM_SCHEME" -showBuildSettings 2>/dev/null | awk -F' = ' '/DEVELOPMENT_TEAM/{print $2; exit}')}"
[ -n "$TEAM" ] || die "cannot determine the team id; set HELM_TEAM_ID"

BUILD_DIR="$HELM_OUT/release"; rm -rf "$BUILD_DIR"; mkdir -p "$BUILD_DIR"
LAST="$(cat "$HELM_REPO/.helm/last-build" 2>/dev/null || echo 0)"
CUR="$(cd "$HELM_REPO/ios/App" && agvtool what-version -terse 2>/dev/null || echo 0)"
NEXT=$(( (CUR > LAST ? CUR : LAST) + 1 ))
( cd "$HELM_REPO/ios/App" && agvtool new-version -all "$NEXT" >/dev/null )
say "build number -> $NEXT (project file changed; commit it)"

AUTH=(-allowProvisioningUpdates -authenticationKeyPath "$KEY" -authenticationKeyID "$ASC_KEY_ID" -authenticationKeyIssuerID "$ASC_ISSUER_ID")

xcodebuild archive -project "$HELM_REPO/$HELM_PROJECT" -scheme "$HELM_SCHEME" -configuration Release \
  -destination 'generic/platform=iOS' -archivePath "$BUILD_DIR/Helm.xcarchive" "${AUTH[@]}" \
  >"$BUILD_DIR/archive.log" 2>&1 || { tail -20 "$BUILD_DIR/archive.log"; die "archive failed"; }

cat > "$BUILD_DIR/ExportOptions.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>method</key><string>app-store-connect</string>
  <key>destination</key><string>upload</string>
  <key>teamID</key><string>$TEAM</string>
  <key>signingStyle</key><string>automatic</string>
  <key>uploadSymbols</key><true/>
</dict></plist>
PLIST

xcodebuild -exportArchive -archivePath "$BUILD_DIR/Helm.xcarchive" -exportOptionsPlist "$BUILD_DIR/ExportOptions.plist" \
  -exportPath "$BUILD_DIR/export" "${AUTH[@]}" >"$BUILD_DIR/export.log" 2>&1 \
  || { tail -20 "$BUILD_DIR/export.log"; die "export/upload failed"; }

mkdir -p "$HELM_REPO/.helm"; printf '%s' "$NEXT" > "$HELM_REPO/.helm/last-build"
record release ok "build $NEXT uploaded to App Store Connect for TestFlight processing"
