#!/usr/bin/env bash
# Install the pinned ast-grep as /usr/local/bin/sg on a GitHub Linux runner. Used by the Review Gate, which scans with
# the project rules, and by the unit test shards in ci.yml, where scripts/__tests__/review-gate-rules.test.mjs proves
# those rules still fire. Works outside the checkout, so nothing lands in the tree the scanners walk.
set -euo pipefail
cd "$(mktemp -d)"

# ast-grep: exact release zip, checksum-verified. ast-grep ships no
# checksum file, so the SHA-256 below is the digest GitHub publishes
# for app-x86_64-unknown-linux-gnu.zip on the 0.45.3 release page
# (confirmed against a local download). The binary must report the
# version we asked for.
ast_grep_version=0.45.3
ast_grep_sha256=f8ac830881339d1edee6b2652f54798c0f4da5a827f2db38a08ee31117783ce8
curl -fsSL "https://github.com/ast-grep/ast-grep/releases/download/${ast_grep_version}/app-x86_64-unknown-linux-gnu.zip" -o ast-grep.zip
echo "${ast_grep_sha256}  ast-grep.zip" | sha256sum -c -
unzip -q ast-grep.zip ast-grep
sudo mv ast-grep /usr/local/bin/sg
ast_grep_reported="$(sg --version)"
if [ "$ast_grep_reported" != "ast-grep ${ast_grep_version}" ]; then
  echo "::error::sg reports '$ast_grep_reported', expected 'ast-grep ${ast_grep_version}'"
  exit 1
fi
echo "$ast_grep_reported"
