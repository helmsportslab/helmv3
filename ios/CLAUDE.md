# Helm iOS shell

Capacitor 9 shell around the Helm web app. The web app is the product; the shell makes it feel like an Apple app.
Read `AGENTS.md` at the repo root first: its invariants (no deploys, merges, emails or secret printing unasked) apply here unchanged.

## How the pieces split

- Web (Next.js, `src/`): content, data, forms, charts. Loaded by the shell from `server.url`.
- Native (`ios/App/App/`): chrome (tab bar, navigation bar), sheets, menus, haptics, notifications, widgets, Live Activities, App Intents, Spotlight. Anything the user touches first or most is native.
- Bridge (`src/lib/native/`): one typed contract in `helm-bridge.ts`. A feature exists only when `hasNativeCapability()` says the installed build has it.

## Commands (run from the repo root)

| Command | When |
| --- | --- |
| `tools/ios/bin/helm-ios verify --quick` | after every native or bridge edit; about a minute |
| `tools/ios/bin/helm-ios verify` | before saying a visible change is done |
| `tools/ios/bin/helm-ios diff --update` | only after a person has looked at the new shots and approved |
| `tools/ios/bin/helm-ios doctor` | when a tool is missing or a build behaves oddly |

Artifacts land in `.helm/ios/` (`report.md`, `shots/`, `diffs/`). Open the screenshots and look at them. A green report is not a design review.

## Definition of done for UI work

1. `verify` passes, and you opened the changed screenshots in light and dark and at the largest text size.
2. Anything the simulator cannot prove (haptics, 120 Hz, Live Activities on the Lock Screen, push) is listed as "needs a device pass" in your summary.
3. A new native capability has a version in `capabilities.ts`, a Swift handler, a web fallback, and a flow or test.

## Never

- Upload to TestFlight unless Nick asked for a build in this conversation; then follow the `ship-testflight` skill. Never submit to App Store review. Pushing `agent/*` and `chore/*` branches is fine; `main`, force and delete pushes are blocked.
- Edit `project.pbxproj` by hand. Use Xcode (MCP) or ask.
- Add a dependency without checking the repo's npm minimum release age and asking first.
- Put Liquid Glass on content. Glass is for controls and chrome only.

## Design standard

Apple's. Use system components first; they adopt new materials automatically. Rules for motion, haptics, glass and type are in `.claude/rules/native-feel.md`. Use Chrome DevTools for the web layer, Maestro and MobileBuildMCP for the native layer, Safari for inspecting the WKWebView.

## Subagents

`native-designer` (specs a native surface), `hig-critic` (scores screenshots), `sim-qa` (runs verify and triages), `app-reviewer` (App Store risk), `perf` (reads hitch traces). They are read-only. Use them in parallel after a change, then fix what they find yourself.
