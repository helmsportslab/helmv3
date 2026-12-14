---
name: ios-verify
description: "Verify a Helm iOS change end to end: lint, build, screenshots in light, dark and large text, visual diff, Maestro flows, accessibility audit, App Store preflight. Use after any change under ios/ or src/lib/native/, or when asked whether the app looks and works right."
---

# Verify a Helm iOS change

1. Run `tools/ios/bin/helm-ios verify --quick` first. Fix anything it reports before going on.
2. Run `tools/ios/bin/helm-ios verify`. It writes `.helm/ios/report.md`.
3. Open each changed screenshot in `.helm/ios/shots/` with Read, light and dark and the largest text size. If `.helm/ios/diffs/` has images, open those too.
4. For anything that needs judgement, run the `hig-critic` subagent on the shot paths and the `sim-qa` subagent on the report, in parallel. For native surfaces that touch review risk, add `app-reviewer`.
5. Fix what they find. Re-run step 2. Stop when it passes and the screenshots look right to you.
6. Report: the verdict, what changed visually (one line per screen), and a "needs a device pass" list (haptics, 120 Hz, push, Live Activities).

Do not accept new baselines (`helm-ios diff --update`) yourself. Show the person the before and after and let them approve.
