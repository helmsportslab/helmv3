#!/usr/bin/env bash
# App Store preflight. Static checks; needs no simulator. Catches the usual rejection causes early.
# shellcheck source=common.sh
. "$(dirname "${BASH_SOURCE[0]}")/common.sh"

step "App Store preflight"
init_out
IOS_APP="${HELM_IOS_APP_DIR:-$HELM_REPO/ios/App/App}"
PLIST="$IOS_APP/Info.plist"
[ -f "$PLIST" ] || { record review fail "no Info.plist at $PLIST"; exit 1; }
pb() { /usr/libexec/PlistBuddy -c "Print :$1" "$PLIST" 2>/dev/null || true; }
plist_has() { grep -q "<key>$1</key>" "$PLIST"; }

# 1. Privacy manifest (required for apps using required-reason APIs and many SDKs).
if [ -f "$IOS_APP/PrivacyInfo.xcprivacy" ]; then record privacy-manifest ok "PrivacyInfo.xcprivacy present"
else record privacy-manifest fail "missing PrivacyInfo.xcprivacy in $IOS_APP"; fi

# 2. Usage strings for every permission the code or plugins can trigger. The share sheet's Save Image (navigator.share
# with an image file, BestCard and the round card) writes to Photos, so the add string is always needed.
need=(NSPhotoLibraryAddUsageDescription)
grep -rqE 'camera|Camera' "$HELM_REPO/package.json" "$HELM_REPO/capacitor.config.ts" 2>/dev/null && need+=(NSCameraUsageDescription)
for k in "${need[@]+"${need[@]}"}"; do
  plist_has "$k" && record "usage:$k" ok "present" || record "usage:$k" fail "missing in Info.plist"
done
for k in NSCameraUsageDescription NSPhotoLibraryUsageDescription NSPhotoLibraryAddUsageDescription NSLocationWhenInUseUsageDescription; do
  if plist_has "$k"; then
    v="$(pb "$k")"; [ "${#v}" -ge 20 ] && record "usage-text:$k" ok "${#v} chars" \
      || record "usage-text:$k" warn "too terse to pass review: say what it is for"
  fi
done

# 3. Transport security and push entitlement.
if plist_has NSAllowsArbitraryLoads && [ "$(pb NSAppTransportSecurity:NSAllowsArbitraryLoads)" = true ]; then
  record ats fail "NSAllowsArbitraryLoads is true"; else record ats ok "no blanket ATS exception"; fi
ENT="$IOS_APP/App.entitlements"
if [ -f "$ENT" ]; then
  grep -q 'aps-environment' "$ENT" && record push-entitlement ok "aps-environment present" || record push-entitlement warn "no aps-environment"
fi

# 4. Guideline 4.2: a shell that only wraps a website gets rejected. Count shipped native capabilities.
CAPS="$HELM_REPO/src/lib/native/capabilities.ts"
if [ -f "$CAPS" ]; then
  total="$(grep -cE '^\s*[a-zA-Z]+V[0-9]+\s*:' "$CAPS" || true)"
  shipped="$(grep -cE 'minBuild|min:' "$CAPS" || true)"
  floor="${HELM_MIN_NATIVE_SURFACES:-6}"
  if grep -q 'server' "$HELM_REPO/capacitor.config.ts" 2>/dev/null && grep -q 'url' "$HELM_REPO/capacitor.config.ts"; then
    if [ "${shipped:-0}" -lt "$floor" ]; then
      record guideline-4.2 warn "remote server.url with $shipped shipped native capabilities (target >= $floor): ship native chrome, widgets, Live Activity, App Intents"
    else
      record guideline-4.2 ok "$shipped native capabilities shipped"
    fi
  fi
  record capabilities info "$total declared, $shipped with a minimum build"
fi

# 5. Version hygiene.
PBX="$HELM_REPO/$HELM_PROJECT/project.pbxproj"
if [ -f "$PBX" ]; then
  build="$(grep -m1 'CURRENT_PROJECT_VERSION' "$PBX" | grep -Eo '[0-9]+' | head -1)"
  mkt="$(grep -m1 'MARKETING_VERSION' "$PBX" | grep -Eo '[0-9.]+' | head -1)"
  last="$(cat "$HELM_REPO/.helm/last-build" 2>/dev/null || echo 0)"
  if [ -n "$build" ] && [ "$build" -le "$last" ]; then record build-number fail "build $build is not above last uploaded ($last)"
  else record build-number ok "version $mkt build ${build:-?}"; fi
  tgt="$(grep -m1 'IPHONEOS_DEPLOYMENT_TARGET' "$PBX" | grep -Eo '[0-9]+\.[0-9]+' | head -1)"
  record deployment-target info "iOS ${tgt:-?}; glass APIs need an #available(iOS 26, *) gate and a Material fallback below that"
fi

# 6. Anything hard-coded that review tends to flag.
if grep -rIlE 'UIWebView|ASIdentifierManager|advertisingIdentifier' "$IOS_APP" >/dev/null 2>&1; then
  record banned-apis warn "UIWebView or advertising identifier referenced; check ATT and privacy manifest"
else record banned-apis ok "none found"; fi

# 7. Store assets.
if [ -d "$HELM_REPO/ios/store-screenshots" ]; then record screenshots ok "store-screenshots present"; else record screenshots info "no ios/store-screenshots directory"; fi

# 8. rejectless, when the npm release-age policy allows it.
if have npx && [ -n "${HELM_USE_REJECTLESS:-}" ]; then
  if (cd "$HELM_REPO" && npx --no-install rejectless . >"$HELM_OUT/rejectless.txt" 2>&1); then record rejectless ok "clean"
  else record rejectless warn "findings in rejectless.txt"; fi
fi

fails="$(count_status fail)"
[ "$fails" -eq 0 ]
