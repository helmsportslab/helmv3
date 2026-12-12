# helm-ios kit

Automation for the Helm iOS shell: one command to build, screenshot, diff, test, audit and preflight the app, a Claude Code layer that runs it, and a human-gated path to TestFlight. Design and rationale are in the "Helm iOS: 1.5 to 10 roadmap" doc.

## Install

```bash
cd helm-ios-kit
./install.sh --repo ~/Helm/helmv3                 # shows the plan, writes nothing
./install.sh --repo ~/Helm/helmv3 --apply --merge-settings --link
cd ~/Helm/helmv3
tools/ios/bin/helm-ios setup      # Pillow venv for the visual diff
tools/ios/bin/helm-ios doctor     # what is missing on this Mac
```

The installer never overwrites a file that differs (use `--force`), never touches `ios/`, `src/` or `package.json` beyond adding new files, and keeps a backup of `.claude/settings.json`.

## What it installs

| Where | What |
| --- | --- |
| `tools/ios/` | the `helm-ios` CLI, scripts, Maestro flows, CI templates, launchd job |
| `.claude/agents/` | native-designer, hig-critic, sim-qa, app-reviewer, perf |
| `.claude/skills/` | ios-verify, ship-testflight (user-invoked only) |
| `.claude/rules/` | ios.md, native-feel.md (load only for ios and native paths) |
| `ios/CLAUDE.md` | short iOS instructions that load when working under `ios/` |
| `src/lib/native/helm-bridge.ts` | the typed web to native contract |
| `ios/HelmUITests/` | accessibility audit test, to add as a UI test target in Xcode |
| `.github/workflows/` | `ios-verify` on PRs, `ios-release` manual with an approval gate |

## Commands

```
helm-ios doctor [--json|--brief]    helm-ios lint        helm-ios build
helm-ios shots                      helm-ios diff [--update]   helm-ios flows
helm-ios a11y                       helm-ios perf [secs]       helm-ios review
helm-ios verify [--quick|--ci|--perf]
helm-ios release [--dry-run]        refuses without HELM_CONFIRM_RELEASE=yes
```

Everything lands in `.helm/ios/`: `report.md`, `verify.json`, `shots/`, `diffs/`, logs, `.xcresult` bundles.

## Guardrails

- Agents cannot ship: a hook blocks `helm-ios release`, `HELM_CONFIRM_RELEASE`, `-exportArchive`, altool, fastlane upload lanes, GitHub releases and production deploys.
- Agents may push `agent/*` and `chore/*` branches to `origin` and merge `agent/*` pull requests. Force, delete, `main` and option-laden pushes, `--admin` merges and `pr:land --any-branch` are blocked (`claude/hooks/guard-git.py`; tests in `claude/hooks/__tests__/`).
- Release needs a passing `verify` for the exact commit, a clean tree, and an App Store Connect key. In CI it also needs a human approval on the `testflight` environment.
- Agents cannot edit `project.pbxproj`, signing files, `.env` files or visual baselines.

## Run on a Mac (2026-12-12, Xcode 27.2, iOS simulator "iPhone 18 Pro")

- `doctor` and `verify --quick` run. The app builds and launches.
- `verify --quick` fails on lint only: existing findings in `ios/App/App` Swift. `ios/.swift-format` sets 4-space indentation to match the code.
- `build` runs `cap update ios` (a clean install does not compile without it) and leaves tracked files alone. `HELM_CAP_SYNC=1` runs `cap sync` instead, which rewrites files under `ios/App/App/`.
- `perf` skips on the simulator (Instruments does not support hitches there). The real-device path is untested.
- Not run yet: `shots`, `diff`, `flows`, `a11y`, archive and upload.
