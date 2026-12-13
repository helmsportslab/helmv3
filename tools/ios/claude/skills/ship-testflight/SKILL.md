---
name: ship-testflight
description: Prepare a TestFlight build of the Helm iOS app and hand the final upload command to the person. Use only when the user asks to ship, release or send a build to TestFlight.
disable-model-invocation: true
---

# Prepare a TestFlight build

You prepare. The person uploads. Never run `helm-ios release` without `--dry-run`, never set `HELM_CONFIRM_RELEASE`, never push.

1. Confirm the branch and that the working tree is clean (`git status`). If not, say so and stop.
2. Run `tools/ios/bin/helm-ios verify`. It must pass on this exact commit.
3. Run `tools/ios/bin/helm-ios release --dry-run` and show the gate results.
4. Run the `app-reviewer` subagent and include its table.
5. Draft the TestFlight "What to Test" text from `git log` since the last build: three to six plain lines about what a tester should try.
6. Give the person the one command to run themselves:

```
HELM_CONFIRM_RELEASE=yes tools/ios/bin/helm-ios release
```

Tell them it bumps the build number in the project file, which they should commit afterwards.
