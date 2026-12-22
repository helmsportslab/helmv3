#!/usr/bin/env bash
# What the Bash guard lets an agent run. Offline: gh is faked.
# Run: bash tools/ios/claude/hooks/__tests__/guard-release.test.sh
set -uo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
cat >"$tmp/gh" <<'EOF'
#!/bin/sh
case "$3" in
  1) echo '{"headRefName":"agent/x","isCrossRepository":false}' ;;
  2) echo '{"headRefName":"chore/x","isCrossRepository":false}' ;;
  3) echo '{"headRefName":"agent/x","isCrossRepository":true}' ;;
  *) exit 1 ;;
esac
EOF
chmod +x "$tmp/gh"

pass=0; fail=0
t() { # t <allow|deny> <command>
  local rc want=0
  [ "$1" = deny ] && want=2
  jq -nc --arg c "$2" '{tool_input:{command:$c}}' | PATH="$tmp:$PATH" bash "$here/guard-release.sh" >/dev/null 2>&1; rc=$?
  if [ "$rc" -eq "$want" ]; then pass=$((pass+1)); else fail=$((fail+1)); printf 'FAIL want %s: %s\n' "$1" "$2"; fi
}

t allow 'git push -u origin agent/mcp-direct-bins'
t allow 'git push -u origin chore/ios-automation-kit'
t allow 'git -C ~/worktrees/helmv3/x push -u origin agent/x 2>&1 | tail -5'
t allow 'git fetch && git push origin HEAD:agent/x'
t allow 'git stash push -m wip'
t allow 'gh pr merge 1 --squash --auto'
t allow 'npm run pr:land -- 12'
t allow 'tools/ios/bin/helm-ios release --dry-run'
t allow 'tools/ios/bin/helm-ios release'
t allow 'HELM_CONFIRM_RELEASE=yes tools/ios/bin/helm-ios release'
t allow 'vercel deploy' # the user-level vercel-deploy-ask hook asks Nick
t allow 'git status && git log --oneline'

t deny 'git push'
t deny 'git push origin'
t deny 'git push origin main'
t deny 'git push origin HEAD'
t deny 'git push origin agent/x main'
t deny 'git push origin agent/x:main'
t deny 'git push origin :agent/x'
t deny 'git push origin +agent/x'
t deny 'git push origin agent/../main'
t deny 'git push origin "$BRANCH"'
t deny 'git push upstream agent/x'
t deny 'git push --force origin agent/x'
t deny 'git push -f origin agent/x'
t deny 'git push origin agent/x --force-with-lease'
t deny 'git push --delete origin agent/x'
t deny 'git push --mirror origin'
t deny 'git push --no-verify origin agent/x'
t deny 'git -C /tmp/x push --force origin agent/x'
t deny 'git -c remote.origin.url=x push origin agent/x'
t deny 'git --git-dir /tmp/x/.git push origin agent/x'
t deny 'git push origin agent/x && git push origin main'
t deny $'git push origin agent/x\ngit push origin main'
t deny 'bash -c "git push origin main"'
t deny 'echo "$(git push origin main)"'
t deny 'echo `git push origin main`'
t deny 'echo --force | xargs git push origin agent/x'
t deny 'tools/ios/bin/helm-ios release --dry-run && git push origin main'
t deny 'HELM_CONFIRM_RELEASE=yes tools/ios/bin/helm-ios release && git push origin main'
t deny 'fastlane deliver --submit_for_review'
t deny 'gh pr merge 2 --squash'
t deny 'gh pr merge 3 --squash'
t deny 'gh pr merge 9 --squash'
t deny 'gh pr merge --squash'
t deny 'gh pr merge 1 --squash --admin'
t deny 'gh pr merge 1 --repo other/repo'
t deny 'gh --repo other/repo pr merge 1'
t deny 'npm run pr:land -- 12 --any-branch'
t deny 'gh release create v1'

printf '%s passed, %s failed\n' "$pass" "$fail"
[ "$fail" -eq 0 ]
