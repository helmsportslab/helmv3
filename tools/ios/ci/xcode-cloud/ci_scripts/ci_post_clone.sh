#!/bin/sh
# Xcode Cloud: runs after the repository is cloned. Installs web dependencies and syncs Capacitor
# so the Swift package manifest and web assets exist before Xcode resolves and builds.
set -eu
cd "$CI_PRIMARY_REPOSITORY_PATH"

brew install node jq >/dev/null 2>&1 || true
npm ci
node_modules/.bin/cap sync ios
