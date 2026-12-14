#!/bin/bash
set -euo pipefail

# Xcode Cloud pre-build script.
# ci_post_clone.sh already installed node_modules with Node 24, ran cap sync and resolved the Swift
# packages against that tree. Reinstalling here (it used to run a plain `npm ci` with whatever Node was on
# PATH) would rebuild node_modules after the resolve, under a different Node/npm, right before the build
# reads it. So: Node 24 on PATH, and install only if the tree is missing.

cd "$CI_PRIMARY_REPOSITORY_PATH"

NODE_MAJOR=24
if command -v brew &> /dev/null && [ -d "$(brew --prefix "node@$NODE_MAJOR" 2>/dev/null)/bin" ]; then
    NODE_BIN="$(brew --prefix "node@$NODE_MAJOR")/bin"
    export PATH="$NODE_BIN:$PATH"
fi

if [ -d node_modules/@capacitor/ios ]; then
    echo "node_modules present from ci_post_clone.sh; not reinstalling."
else
    echo "node_modules missing; installing with node $(node --version), npm $(npm --version)"
    npm ci --no-audit --no-fund
fi
