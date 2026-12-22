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
| `ios/App/HelmUITests/` | accessibility audit test, in the `HelmUITests` UI test target |
| `.github/workflows/` | `ios-verify` on PRs, `ios-release` manual with an approval gate |

## Commands

```
helm-ios doctor [--json|--brief]    helm-ios lint        helm-ios build
helm-ios shots                      helm-ios diff [--update]   helm-ios flows
helm-ios a11y                       helm-ios perf [secs]       helm-ios review
helm-ios verify [--quick|--ci|--perf]    verify --ci --stage <lint|build|shots|diff|flows|a11y|report>
helm-ios release [--dry-run]        refuses without HELM_CONFIRM_RELEASE=yes
```

Everything lands in `.helm/ios/`: `report.md`, `verify.json`, `shots/`, `diffs/`, logs, `.xcresult` bundles. CI runs `verify` one stage a step (`--stage`), each opening with the runner's free memory, across four jobs on GitHub's standard macOS runner (free on a public repo, 7 GB of memory). The build job compiles the app and its UI tests once with `HELM_BUILD_FOR_TESTING=1` (`build-for-testing`, no simulator). The screenshot job and the audit job each start a fresh machine from those products (`ensure_installed`, `test-without-building`), so the simulator never shares a machine with the compiler. The report job joins their results. `tools/ios/ci/pick-simulator.sh --boot` picks and boots the phone before a stage starts. A hosted runner that starves and drops off takes the whole job log with it, but the step list still shows which stage it died in. Each stage also logs the simulator's state as it starts. A stage that stops before reporting is recorded as a fail with its exit code, and the report stage fails any stage that left no result (a step that timed out, or a lost runner), so a missing stage can't read as PASS. `sim_boot` fails unless the phone really is Booted: on 13 Dec 2026 a hosted runner's simulator was still Shut down after `bootstatus -b`. Every simulator call has a time limit (`bounded`, in `common.sh`, which kills the call's whole process group), because on a starved runner one `simctl` call can wait until the step is killed. On CI only (`CI=true`), each stage prints the largest processes, the stages after the build first stop what Xcode's build left running (no `purge`: it can stall a small VM), and a simulator service that stops answering is restarted between tries. GitHub's standard macOS runner has 7 GB of memory, and the 13 Dec runs fell from 77% free before the build to about 30% after it. The report stage never asks the simulator anything, so it is written even when the simulator service has stopped answering.

### Screens, settings and the signed-in pass

```
helm-ios signed-in [--role player|coach] [--keep-server]
```

- `shots` opens each route in `config/routes.txt` by launching the Debug app with `HELM_TEST_PATH`, then photographs it in light and dark at two text sizes, and once each with Increase Contrast, Reduce Transparency and Bold Text (`HELM_A11Y_VARIANTS`).
- `signed-in` does the same for every screen of the phone's section switcher, signed in: 12 for a player (`config/routes-signed-in.txt`), 13 for a coach (`config/routes-signed-in-coach.txt`). It serves a production build of the site against staging on this Mac, signs in a demo account (`scripts/clubhouse/audit/session.mjs`, no password), builds the app against that server, then runs `shots`, `diff` and the accessibility audit on every screen. Output goes to `.helm/ios-signed-in/<role>/`, baselines to `ios/visual-baselines/signed-in/<role>/`. Production is never used. To review, open `screens/` in that folder: a folder per screen with each shot named by its setting (Light, Dark, largest text, Bold Text, Increase Contrast, Reduce Transparency), and in `screens/sheets/` one captioned sheet per screen (`lib/label_shots.py`). If helm-memguard stops the staging server under memory pressure, the server restarts itself once the pressure has eased, and the shots it interrupted are taken again.
- The launch values live in `ios/App/App/UITestLaunchValues.swift`, inside `#if DEBUG`, so they are not in TestFlight or App Store builds. A session is accepted only when the app loads a server on this Mac, and it replaces every cookie the app holds for that server: a coach run's cookies left beside a player's session once signed the player run in as the coach.
- The server is a production build of the site against staging (`lib/staging-server.mjs`), served by `next start` at about 300 MB. It is built once, with the kit's simulator shut down, through `scripts/serialize.mjs` with the same Turbopack build and type-check heap as `npm run build`, and reused until `HELM_REBUILD=1` (rebuild after changing web code). `HELM_SIGNED_IN_SERVER=dev` uses the audit's `next dev` instead, which reaches 5 GB on one screen.
- Memory (16 GB Mac): the web build, the app build and the simulator never run at the same time. Every screenshot and the audit wait while `~/.helm-gates/PAUSE` exists (helm-memguard sets it under memory pressure and pauses the largest dev server). A shot that a server restart or pause crossed, or that shows nothing, is taken again, up to three times; the audit relaunches a screen that comes up as the offline page.
- `HELM_SHOTS_BUDGET` (seconds) stops the screenshot matrix once it has run this long and records how many it took. The stage also stops at once when the first screen never draws in three tries. CI sets 1080, under the step's 25 minutes, and raises `HELM_LAUNCH_WAIT` (30 s), `HELM_SHOT_WAIT` (20 s) and `HELM_PAINT_TIMEOUT` (60 s) to 90, 60 and 120 for its slower runner.
- `HELM_BOOT_WAIT` (seconds, default 180) caps each wait for the simulator to report ready.
- `HELM_A11Y_TIMEOUT` (seconds) is the audit's whole budget, setup included (finding the target and booting the simulator). Past it the audit stops and records a fail with the end of `a11y.log` printed, instead of an outer limit cutting it off with nothing said. CI sets 1200, under the step's 25 minutes: the audit takes about 100 s on a Mac on a desk and over 8 minutes on GitHub's runner.
- `HELM_FIRST_LIST_WAIT` (seconds, default 300) caps each of the two tries at a fresh CI machine's first `simctl list` (`pick-simulator.sh`), with the simulator service restarted between them on CI only.
- `HELM_SIM_LIST_WAIT` (seconds, default 60) caps each of three tries at `simctl list`. CI sets `HELM_BOOT_WAIT` to 60 so the audit's setup fits its budget. The audit finds its UI test target by reading the project file with `plutil`, not with `xcodebuild -list`.
- The audit runs on the kit's one simulator (`-parallel-testing-enabled NO`): parallel testing boots a clone of the phone per test class, about 5 GB each. Each issue is written to `a11y-issues.txt` with its element's type, label and frame, because web content reports every element as "WebAccessibilityObjectWrapper".

## Guardrails

- Agents may upload a TestFlight build when Nick asks for one in that conversation. App Store review submission stays with a person. `claude/hooks/guard-release.sh` blocks `fastlane deliver` and GitHub releases in a session that loads the kit's `claude/settings.json`; the repo's shared `.claude/settings.json` does not load that hook, so there it is an instruction, not a block. Vercel deploys are confirmed by Nick's user-level hook, not this one.
- Agents may push `agent/*` and `chore/*` branches to `origin` and merge `agent/*` pull requests. Force, delete, `main` and option-laden pushes, `--admin` merges and `pr:land --any-branch` are blocked (`claude/hooks/guard-git.py`; tests in `claude/hooks/__tests__/`).
- Release needs a passing `verify` for the exact commit, a clean tree, and an App Store Connect key. In CI it also needs a human approval on the `testflight` environment.
- Agents cannot edit `project.pbxproj`, signing files, `.env` files or visual baselines.

## Run on a Mac (2026-12-12, Xcode 27.2, iOS simulator "iPhone 18 Pro")

- `doctor`: all checks pass except the App Store Connect key (not on this Mac). Maestro, Proxyman (MCP) and RocketSim (CLI and agent skill) are installed.
- `lint`: SwiftLint and swift-format clean on `ios/App/App` and `ios/App/HelmUITests`.
- `build` runs `cap update ios` (a clean install does not compile without it) and leaves tracked files alone. `HELM_CAP_SYNC=1` runs `cap sync` instead, which rewrites files under `ios/App/App/`.
- `a11y` on the signed-out start page: passes. Cold launch in a simulator Debug build: about 4.5 s (3.3 to 6.6 s); measure on a device before reading anything into it.
- The launch screenshot that came out black was taken half a second after launch: the timeline shows black at 0.5 s, the canvas at 1.5 s and the sign-in page by 3 s. `flows/00-launch.yaml` now waits for the page.
- `perf` skips on the simulator (Instruments does not support hitches there). Device passes (perf, haptics, Face ID) are not run.
- Not run: archive and upload (people only).
