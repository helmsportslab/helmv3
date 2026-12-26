# iPhone app

Status: current. This hub routes to the docs below. Owner: Nick.

## Purpose and roles

The App Store app. It shows the live website inside a native iPhone shell, so most changes reach it with a web deploy;
only a change to the shell needs a new build through TestFlight.

## Observable behavior

Written down in [`memory/features/ios-native-shell.md`](../../../memory/features/ios-native-shell.md): launch, haptics,
push, links that open the app, and how the web asks what the installed build can do. Parts of it describe build 9; the
code wins where they disagree.

## Implementation pointers

- Rules for this folder, and what an agent may not do: `ios/CLAUDE.md`.
- Shell: `ios/App/App/`. The contract between the website and the shell: `src/lib/native/`.
- Build, screenshots, checks: `tools/ios/bin/helm-ios`, explained in `tools/ios/README.md`.

## Shared references

- TestFlight and the App Store: the newest `RELEASE_CANDIDATE_*` in `ios/appstore/`, and `ios/appstore/SUBMISSION.md`.
  Nick uploads and submits; agents prepare.
- What still blocks a submission: `ios/appstore/READINESS-2026-12-16.md`.
- Feel and materials: `.claude/rules/native-feel.md`. Which browser or phone proves what: `.claude/rules/browsers.md`.

## Verification

`tools/ios/bin/helm-ios verify --quick` after an edit, `verify` before a visible change is called done. Smoothness and
haptics need the real iPhone.

## Gaps and history

Audits: `docs/audits/`. What changed and why: `memory/ledgers/changes/`.
