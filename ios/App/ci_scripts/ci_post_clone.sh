#!/bin/bash
# Xcode Cloud post-clone: install JS deps, cap sync, regenerate Package.resolved.
#
# HISTORY of failures this script defends against (read before editing):
#   1. Stale committed Package.resolved → originHash mismatch (PR #250/#251):
#      cap sync rewrites CapApp-SPM/Package.swift every build, so the resolved
#      file MUST be regenerated here, after cap sync.
#   2. "node_modules/@capacitor/* doesn't exist" at resolution time
#      (2026-06-10): CapApp-SPM/Package.swift references LOCAL PATH packages
#      under node_modules — if npm ci silently fails (brew/node flake, network)
#      every later step explodes with misleading SPM errors. This script now
#      fails LOUDLY at the exact phase that broke, with diagnostics.
set -euo pipefail
trap 'echo "### ci_post_clone FAILED at line $LINENO (phase: ${PHASE:-unknown}) ###" >&2' ERR

PHASE="env"
echo "=== [1/6] Environment ==="
if [ -z "${CI_PRIMARY_REPOSITORY_PATH:-}" ]; then
    echo "ERROR: CI_PRIMARY_REPOSITORY_PATH is not set — refusing to guess cwd" >&2
    exit 1
fi
cd "$CI_PRIMARY_REPOSITORY_PATH"
echo "cwd: $(pwd)"

# --- THE FIX for "a resolved file is required when automatic dependency
# resolution is disabled" (root cause of every prior Xcode Cloud SPM failure) ---
# Xcode Cloud turns ON IDEPackageOnlyUseVersionsFromResolvedFile by default, which
# forbids SwiftPM from resolving ANY dependency that isn't already pinned in the
# committed Package.resolved. But `cap sync` (phase 5) rewrites
# CapApp-SPM/Package.swift every build, drifting the resolved file's originHash —
# so the resolver MUST run to re-pin it. With the lock on, both the regenerate in
# phase 6 AND Xcode Cloud's own build-step resolution hard-fail. Turn it OFF here
# (persists in the user domain for the rest of this build, including the Archive
# step). Ref: swiftlang/swift-package-manager#6914.
PHASE="enable-spm-resolution"
echo "=== [1b] Enable automatic SwiftPM resolution (Xcode Cloud disables it) ==="
defaults write com.apple.dt.Xcode IDEPackageOnlyUseVersionsFromResolvedFile -bool NO || true
defaults write com.apple.dt.Xcode IDEDisableAutomaticPackageResolution -bool NO || true

PHASE="node-install"
echo "=== [2/6] Node.js ==="
export HOMEBREW_NO_AUTO_UPDATE=1
export HOMEBREW_NO_INSTALL_CLEANUP=1
# Node 24, the version package.json's engines asks for (24.x) and every working build uses. Plain
# `brew install node` gave Homebrew's newest Node (26 in Dec 2026, with npm 12) on these images, and the
# Swift package resolve has failed on every Xcode Cloud build since the Capacitor 9 bump with
# "multiple similar targets 'Capacitor', 'CapacitorCordova', ... appear in package 'capacitor' and 'ios'":
# Capacitor 9 reaches @capacitor/ios through node_modules paths, so how npm lays out node_modules decides
# whether SwiftPM sees one Capacitor package or two. Locally (Node 24.24, npm 11) the same steps resolve clean.
NODE_MAJOR=24
if ! command -v node &> /dev/null || [ "$(node --version | sed -E 's/^v([0-9]+).*/\1/')" != "$NODE_MAJOR" ]; then
    echo "Node.js $NODE_MAJOR not active (found: $(node --version 2>/dev/null || echo none)), installing node@$NODE_MAJOR via Homebrew..."
    brew install "node@$NODE_MAJOR" || { echo "brew install node@$NODE_MAJOR failed once — retrying"; brew install "node@$NODE_MAJOR"; }
    NODE_BIN="$(brew --prefix "node@$NODE_MAJOR")/bin"
    export PATH="$NODE_BIN:$PATH"
fi
echo "node: $(node --version)  npm: $(npm --version)"
if [ "$(node --version | sed -E 's/^v([0-9]+).*/\1/')" != "$NODE_MAJOR" ]; then
    echo "ERROR: expected Node $NODE_MAJOR.x on PATH, got $(node --version)" >&2
    exit 1
fi

PHASE="npm-ci"
echo "=== [3/6] npm ci ==="
npm ci --no-audit --no-fund || {
    echo "npm ci failed once — retrying after cache clean"
    npm cache clean --force || true
    npm ci --no-audit --no-fund
}

PHASE="verify-plugins"
echo "=== [4/6] Verify every Package.swift local path package exists ==="
# Every node_modules path referenced by the (committed, pre-sync) manifest must
# exist NOW — if any is missing, npm ci did not deliver what package.json
# promises, and every later SPM step would fail with misleading errors.
MISSING=0
while IFS= read -r pkg; do
    if [ ! -d "$pkg" ]; then
        echo "MISSING: $pkg" >&2
        MISSING=1
    fi
done < <(grep -oE 'node_modules/@capacitor/[a-z-]+' ios/App/CapApp-SPM/Package.swift | sort -u)
if [ "$MISSING" -ne 0 ]; then
    echo "ERROR: npm ci completed but plugin paths are missing. Contents of node_modules/@capacitor:" >&2
    ls node_modules/@capacitor >&2 2>&1 || echo "(node_modules/@capacitor does not exist at all)" >&2
    exit 1
fi
echo "All referenced @capacitor plugin paths present."
# Where each Capacitor package really lives. One real directory per package is what SwiftPM needs; a
# symlinked or nested layout here is what makes it see Capacitor twice.
for pkg in node_modules/@capacitor/*/; do
    echo "  $pkg -> $(cd "$pkg" && pwd -P)"
done

PHASE="cap-sync"
echo "=== [5/6] Capacitor sync ==="
npx cap update ios
npx cap sync ios
ls -la ios/App/App/capacitor.config.json

PHASE="spm-resolve"
echo "=== [6/6] Regenerate SwiftPM Package.resolved ==="
# cap sync rewrote CapApp-SPM/Package.swift, so the committed resolved file's
# originHash is stale. Xcode Cloud's build step runs with automatic dependency
# resolution DISABLED, which hard-fails on both a stale AND a missing resolved
# file — regenerate it here with the same Xcode that will build. Since
# Capacitor 9 there may be no remote dependency at all (see below).
RESOLVED="ios/App/App.xcodeproj/project.xcworkspace/xcshareddata/swiftpm/Package.resolved"
rm -f "$RESOLVED"
xcodebuild -resolvePackageDependencies -project ios/App/App.xcodeproj -scheme App \
  || xcodebuild -resolvePackageDependencies -project ios/App/App.xcodeproj

# Capacitor 9 points every package at node_modules, including the core
# Capacitor package (Capacitor 8 pulled capacitor-swift-pm from GitHub). With no
# remote package there is nothing to pin, so Xcode writes no Package.resolved.
# That is a success, not a failure: automatic resolution was turned back on in
# phase 1b, and local packages never need a pin.
if [ -f "$RESOLVED" ]; then
    echo "=== Regenerated Package.resolved: ==="
    cat "$RESOLVED"
elif grep -q '\.package(url:' ios/App/CapApp-SPM/Package.swift; then
    echo "ERROR: CapApp-SPM has a remote package but Package.resolved was not regenerated at $RESOLVED" >&2
    exit 1
else
    echo "=== No Package.resolved: every Swift package is local, nothing to pin ==="
fi

echo "=== ci_post_clone complete ==="
