# Clubhouse release candidate — 2026-10-02

> **Historical.** Clubhouse went live for every team on 2026-11-15 and the flag
> and its switches are removed. This page records the plan as it was. Current
> state, rollback and what is left: [STATUS.md](STATUS.md).

## October 6 current audit

[ALL_PAGE_AUDIT.md](ALL_PAGE_AUDIT.md) inventories the current flagged
implementation across all 15 page families and links current test/browser
evidence. [SMOOTHNESS_AUDIT.md](SMOOTHNESS_AUDIT.md) records the reproduced
appearance-store repair and remaining motion/profiling findings. Older
measurements below retain their original source and device scope; release
acceptance remains partial. No production flag or deployment changed.

Candidate: `codex/clubhouse-design-fidelity`,
[PR #2121](https://github.com/njrini99-code/helmv3/pull/2121).
The PR head and its check results identify the exact candidate. This document
records release preparation; it does not authorize a merge or deployment.

## Result and scope

The supplied designs govern the repaired mobile presentation. Green and ivory
remain; Messages follows the owner’s Apple Messages display and interaction
reference. Cards and bubbles regain layered material, phone layouts gain space,
sign-in keeps course artwork visible, and arrival frames the animated golf hole.
All-day events display dates. Missing data remains visibly unknown or absent.

Messages additionally preserves the reader’s position while the composer or
viewport resizes. An attachment request uses stable message and attachment IDs.
A lost response retains the exact uploaded request through a same-tab reload;
Retry confirms or completes it without sending a second message. A partial
attachment failure retains only unsaved files, without resending delivered text.
Recovery is scoped to the authenticated user and conversation and clears with
logout. No migration, RLS relaxation or production data write is included.

## Evidence

- Coach and player signed in with real passwords against a disposable local
  Supabase database. WebKit observed the welcome route, golf hole, camera push,
  moving ball, dashboard and Messages for both roles.
- A text message, quoted reply and quoted photo committed exactly once. Both
  authenticated sessions read all three under participant RLS. The recipient
  downloaded the signed photo: 25,327 bytes. No settled page errors occurred.
- The local report is `/tmp/helm-clubhouse-local-flow/report.json` with role
  screenshots alongside it. These are local artifacts, not production evidence.
- WebKit phone layouts, reply gestures, multiline input, reduced motion,
  composer resize and preserved older-reader position have scoped evidence in
  page VERIFY logs. The local gallery is
  `.helm/screenshots/clubhouse/GALLERY.html`.
- A second local WebKit report,
  `/tmp/helm-clubhouse-local-recovery/report.json`, records two responses lost
  after commitment, a page reload and explicit Retry. All three requests used
  the same IDs; read-back remained one message and one attachment. The pending
  marker cleared only after confirmation, and the recipient could read the photo.
- Settled 390px WebKit recovery geometry stayed within the viewport. A
  150-character unbroken filename exposed chip overflow; its scoped wrap fix
  keeps the chip and composer bounded. Forty-one captures pass screenshot
  registry checks.
- Focused action, hook and UI tests exercise refusal, partial completion,
  unknown outcomes, duplicate replay, authorization, logout and storage denial.
  Final focused checks passed: 61 backend/recovery cases, 92 Messages/audit/
  anchor cases and 144 Hub cases. Scoped ESLint, 67 Clubhouse tooling tests,
  knowledge/generated checks, Markdown ratchet and whitespace checks passed.
- Final production build exited 0: compiled in 5.0min, TypeScript finished in
  90s, all 181 static pages generated and the route table emitted. The PR
  records the exact pushed head and its GitHub check results.

## Runtime dependency review

Both sharp overrides move from `0.35.3` to `0.35.5`, including its platform
binaries. The installed native runtime reports libheif `1.23.5` and librsvg
`2.63.2`; AVIF-to-WebP and SVG-to-PNG decode checks passed. This addresses the
maintainer’s [libheif advisory](https://github.com/lovell/sharp/security/advisories/GHSA-rgj7-g3m4-5g8c)
and [librsvg advisory](https://github.com/lovell/sharp/security/advisories/GHSA-wq5f-xc86-pv6w).
The anonymous Next image optimizer is reachable; removing the vulnerable decoder
pin is part of this release rather than relying on the messaging display path.

`npm audit --omit=dev` still exits 1 with four entries (three high, one low).
The scoped review found no Clubhouse/auth/message input path to their exploit
conditions: gRPC server authorization (the app has client exporters), untrusted
glob patterns (build/utility dependencies), and DOMPurify in-place sanitization
with a node-removing hook (no such source use). This is an explicit scope limit,
not a clean dependency audit or product-wide security verdict. No unrelated
package versions were updated. A disposable npm 10 production-only install
retained Sharp’s native libraries and passed the same decode checks. The Linux
production install plan includes its matching native binaries.

The Vercel dry-run manifest originally included local `.helm/` state. The upload
exclusions and checked repository manifest now exclude it: 44/44 required paths
are covered, and the final 8,327-file upload omits screenshots, telemetry, local
env files, dependencies and build output. The coverage tool’s ten tests pass.

## Release conditions

The release remains blocked until the candidate’s checks are green and the
owner accepts the phone experience and rollout plan. Physical iPhone Safari,
VoiceOver and device frame timing have not been verified on this host; desktop
WebKit is supporting evidence, not that acceptance.

Production was read on 2026-10-02 through `release:status`:
`ef6e017a24d5417cf866e0651a4b7a7835930b5d` served at
`https://helmsportslabs.com`; `origin/main` was
`cbc1c0d1b7b4111fb9fc5ebbcd9e7263dd45a4c5`, three commits ahead.
At the time the routine weekly deployment allowance was 2 of 2 used. That
budget was removed on 2026-10-07; agents now deploy directly (AGENTS.md
"Production").

Updated 2026-10-12: `golf_clubhouse_ui` and `golf_clubhouse_front_door` are off
in production (`golf_clubhouse_ui` was on from 2026-10-08 to 2026-10-11 by
mistake through #2180, and #2188 turned it off). `HELM_CLUBHOUSE_TEAMS`
provides the server-side team allowlist. The canary steps, rollback and
turn-on criteria are in [STATUS.md](STATUS.md). A public front-door flag applies
globally, so a
team canary must not be described as a per-team sign-in rollout.

The existing complete-swap audit still names owner-held database work and phone
acceptance. Consult [SWAP_AUDIT.md](SWAP_AUDIT.md) and
[HELD.md](../../supabase/migrations/HELD.md) before enabling Clubhouse broadly.
In particular, qualifier reasoning isolation, round-submit version checks and
stats/cache corrections must be reconciled with the approved rollout. This PR
does not discharge those holds or claim product-wide completeness. Weather and
season-week figures still lack a real source and remain absent.

Read-only live ledger and function/grant checks confirmed these versions are
still unapplied on `qmnssrrolpinvwjjnufo`:

| Dependency | Pending versions |
| --- | --- |
| Qualifier privacy | `20260929200000` |
| SG correction | `20260930150000` |
| Cache chain, in order | `20260924120000` → `20260924140000` → `20260925120000` → `20260928120000` → `20260928150000` |
| Submit version guard | `20261001000000` |
| Lost-round integrity | `20261001120000` |

The `is_test` prerequisite `20260924130000` is already applied. The currently
served app has the compatible qualifier reader, so that prerequisite needs no
additional app release. Live grants still expose `coach_reasoning` to
`authenticated`, and the coach-only reasons RPC is absent. The SG migration
supersedes `20260928160000`; apply only the later correction, with approved
recomputation afterward. The cache chain requires test exclusions last, then
cache/Standing refresh. Matching pre-apply hashes support the plan; they do not
prove post-apply results or authorize these customer writes.

Q120 requires an app change as well as SQL: both engines hold a server timestamp
but omit it from terminal submission payloads, and submit conflicts currently
use the generic failure surface. The proposed correction carries the acknowledged
timestamp through direct/offline submissions and activates the existing Reload
banner on conflict while preserving recovery copies. The owner behavior decision
is pending. The held SQL is optional for missing-token legacy payloads, so applying
it alone does not establish stale-submit protection.

Message notification fanout remains best effort. Confirmed fresh writes schedule
it once; confirmed replay suppresses another fanout. A process dying before its
post-response callback is an existing delivery boundary; no durable outbox is
introduced here.

## Owner release path

1. Review and approve the exact green PR head and the phone result.
2. Decide the team allowlist, front-door behavior, required held migrations and
   deployment budget. Apply only reviewed, merged SQL through the documented
   production apply path, then verify its schema and data results.
3. Merge through `npm run pr:land -- 2121`. Production release uses the deploy
   command in `docs/setup/DEPLOY.md` from clean, current canonical `main`,
   linked to Vercel project `prj_qPgC4eErTUsaSmv40EiQMNuTpuEV`.
4. Verify `npm run release:status` reports the approved served SHA, then run
   authorized coach/player acceptance against the selected rollout teams.
5. If acceptance fails, request rollback or promotion explicitly. Restore the
   prior approved deployment or disable the approved flags through the release
   path; never treat a source push as a rollback of the served application.

## Visual review follow-up

Fresh settled WebKit captures cover coach/player Home, Calendar, Rounds, round
review, Classes, Roster, team/player Stats, Hub, Qualifiers, Messages and auth.
Phone widths are 375/390/430px, with desktop 1440px and shorter viewport checks.
Manual comparison uses the supplied ZIP6 and its handoff boards. These are
fixture/local screenshots, not production customer or physical iPhone evidence.

The review found and repaired a six-line draft partly hidden inside the phone
editor. Its 144px cap includes padding/borders; all six lines now fit, and
longer drafts scroll to the final caret. Stats phone date fields grow from 38
to 44px. Other compact drawn controls already have nonoverlapping 44px expanded
targets, verified by hit testing. The Qualifiers search hint fits narrow phones.

The local review gallery is `/tmp/helm-clubhouse-visual-review/GALLERY.html`.
Auth frames show the golf hole, camera movement and ball before updates enter;
they do not establish device frame rate. No blocking visible defect remains in
the reviewed settled states. Subsidiary forms, real keyboard/browser chrome,
VoiceOver and the owner’s physical-device acceptance remain outside this pass.

## Owner feedback: floating surfaces and overlay stability

October 2 follow-up removes decorative card and reply rails, strengthens the
shared elevation ladder, and protects welcome text from its course artwork.
Bottom and side overlays preserve underlying scroll position through nested
openings and animated exits. Dialog titles are unique; drag tracking follows
one primary pointer and cancels cleanly.

Local WebKit checks cover 375/390/430px sheet lifetimes and Messages layouts;
phone/desktop surface samples and forced-color/reduced-motion samples were
inspected. Physical iPhone Safari frame pacing remains unverified. This
follow-up does not change production data, release holds or deployment status.
Shared CSS and the new overlay helper remain semantically unmapped by the
feature registry; P001 and page design handoffs document their contract.

## Whole-app smoothness follow-up

The follow-up runtime is committed as e8a103c2a. It consolidates remaining
custom dialog lifetimes, fixes narrow Round setup and Settings controls,
retains Roster message recipients, stabilizes phone Stats card/loading
geometry and gives slow feedback the lifetime of its request and team scope.
[UX_OPTIMIZATION.md](history/UX_OPTIMIZATION.md) records the measured limits and
remaining task coverage.

The optimized local build passed in 282 seconds, including TypeScript,
181 static pages and route output. The affected phone period follow-up passed
nine cases / 27 trials: worst raw layout shift 0.1116 → 0.0015, with no blank
flash or recorded runtime problem and zero median blocking time in all nine
cases. The broader prior baseline and Messages stress remain separately
identified; this is not physical Safari or production-network evidence.

The new Preview was created against that exact runtime source:
[Clubhouse candidate](https://helmv3-820ui659p-nick-rinis-projects.vercel.app/golf/login).
The build and runtime release variable both name e8a103c2a. Deployment READY
status and the served `/api/health` release are verification requirements;
their current result is recorded in PR #2121. Later documentation-only commits
do not change the measured runtime. Fixture-only routes remain unavailable
in Preview builds. No production deployment or feature flag was changed.

### Local stack cleanup incident

After the performance fixture cleanup verified zero remaining team/player/user
references, the agent incorrectly stopped local Supabase with `--no-backup`.
That removed the local `helmv3` data volumes. The stack had started from an
existing local backup, so absence of unrelated prior local data is not proved.
Recovery preserved two post-incident Docker disk images and read-only physical
copies of three surviving test clusters. One verified copy was used to recreate
the local development baseline: 276 public tables with RLS, 934 policies, 56 PGA
standards and 28 metric rows. Local Supabase start, Auth sign-in, authenticated
API reads and owned test-account cleanup passed. Fresh complete logical backups
were saved privately with checksums. The local stack is running again.

**The deleted original data has not been recovered.** The surviving copies
contain no user accounts, teams, players, rounds or messages. Most inspected
deleted-file blocks read as zero; journal metadata did not yield a usable
database cluster.
No pre-incident database dump or disk image was found in the accessible paths
checked. Trash remains unchecked because macOS denied terminal access and
Computer Use reported the Mac locked; an unlock/backup-location request is
pending. Recovery evidence and backups remain private and uncommitted under
`~/.helm-recovery/2026-10-02-local-supabase/`. Production was untouched, and the
original surviving test volumes were preserved.
