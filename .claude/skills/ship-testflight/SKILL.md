---
name: ship-testflight
description: Build and upload a TestFlight build of the Helm iOS app. Use only when the user asks to ship, release or send a build to TestFlight.
disable-model-invocation: true
---

# Ship a TestFlight build

Upload only a build the user asked for in this conversation. Never submit to App Store review, and stop at the first gate that fails.

1. Confirm the branch and that the working tree is clean (`git status`). If not, say so and stop.
2. Run `tools/ios/bin/helm-ios verify`. It must pass on this exact commit.
3. Run `tools/ios/bin/helm-ios release --dry-run` and show the gate results.
4. Run the `app-reviewer` subagent and include its table. If it finds a likely rejection, say so before uploading.
5. Draft the TestFlight "What to Test" text from `git log` since the last build: three to six plain lines about what a tester should try.
6. When every gate passes, upload:

```
HELM_CONFIRM_RELEASE=yes tools/ios/bin/helm-ios release
```

7. It bumps the build number in the project file. Commit that on an `agent/*` branch, and report the build number and the upload result.
