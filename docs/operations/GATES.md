# Gates on a shared machine

The heavy gates (`typecheck`, `typecheck:fast`, every `test*` script, `build`,
and the vitest steps of `check:changed`) are scheduled, not just run. This page says how and why, so nobody removes the wrapper thinking it
is slowing them down.

## What runs where

- **typecheck, typecheck:fast**: `node scripts/serialize.mjs --weight 2 -- tsc --noEmit`
  (`tsgo` for `:fast`). One run loads every file under `src/` plus every
  declaration under `node_modules`. `tsgo` peaks at about 10 GB after any
  edit (measured below), so it takes the whole queue: one at a time.
- **test, test:run, test:file, test:\***: `node scripts/serialize.mjs -- vitest …`,
  one slot. One worker per fork; capped at 3 forks in `vitest.config.ts`.
  `test:all` and `test:coverage` take both slots. `check:changed` queues its
  two vitest steps the same way, one slot each.
- **build**: `node scripts/serialize.mjs --weight 2 -- next build --turbopack`. Turbopack
  is what Vercel runs (`vercel.json` `buildCommand`: `npm run build` with a
  12 GB heap, as in `ci.yml`; 8 GB unless the caller sets one); its build
  cache lives in `.next/cache/turbopack`. Static generation is capped at 3
  workers by `experimental.cpus` in `next.config.mjs`.
- **build:webpack**: the previous webpack build (`next build --webpack`, with
  the same prebuild/postbuild steps), kept as the fallback. Use it in a
  worktree whose `node_modules` is a symlink to the main checkout's if
  Turbopack refuses to resolve outside `turbopack.root` (see
  docs/operations/WORKSPACES.md); it is not what production ships.

`scripts/serialize.mjs` keeps a lock directory at `~/.helm-gates/`. The machine
has two slots across every worktree; a gate takes `--weight` of them (1 by
default, 2 for a type-check, a build or the full suite) and the rest print one
line and wait. A weight-2 gate writes two lock files, so a worktree still on an
older copy of the script, which counts lock files, sees its real size.

- **First come, first served.** A waiting gate leaves a `.wait` file, and no
  gate starts while an older one is still waiting, so a type-check is not
  starved by test runs that keep fitting into a free slot. A waiter that memory
  pressure is holding back does not count: at a warning, a queued type-check
  waits and the test runs behind it still start.
- **Memory pressure.** On macOS a gate does not start while the kernel reports
  critical memory pressure, and a weight-2 gate does not start at a warning
  either. `HELM_GATE_PRESSURE=0` turns this off.
- **Nesting.** The wrapped command runs with `HELM_GATE_HELD=1`; a gate started
  inside it runs at once instead of queueing behind its own slot.

A lock or waiter whose process has died is cleared on the next scan. The
wrapped command's exit code is passed through unchanged.

The wait is capped at 8 minutes (`HELM_GATE_MAX_WAIT_MS`). Past that the gate
does not start: it exits 75 at once and prints `queued, retry with: <cmd>`.
75 means "never ran", so a wrapper can retry exactly that and nothing else; a
gate that ran and failed keeps its own exit code.

`HELM_GATE_SLOTS=<n>` widens the queue on a bigger machine. `HELM_GATE_NOWAIT=1`
bypasses it for a one-off. Neither is set in CI, where one job is one run and
the wrapper is a no-op.

## Why

Measured on the owner's laptop on 2026-09-05 with five agent worktrees running
their gates at the same time: swap at 3.8 GB of 4 GB, load average 26,
seventeen typecheck, test and build processes. Each gate on its own was already
as light as it gets (`skipLibCheck`, `incremental`, `isolatedModules` are all
on); the cost was that they all ran together. Scheduling them is the fix.
Individual runs sometimes wait half a minute; the machine stops swapping and
total throughput goes up.

## Memory, measured 2026-12-03

On the owner's 16 GB laptop, peak memory footprint (`/usr/bin/time -l`, which
counts compressed memory) of `tsgo --noEmit -p tsconfig.json`:

| Run | Peak | Time |
| --- | --- | --- |
| Cold cache, default | 10.3 GB | 18 s |
| Week-old cache (main's), default | 10.3 GB | 15 s |
| Cache current, nothing changed | 2.7 GB | 2 s |
| Cold, `--checkers 2` | 9.5 GB | 21 s |
| Cold, `--singleThreaded` | 8.7 GB | 26 s |
| Cold, `--checkers 2`, `GOMEMLIMIT=2GiB` | 8.2 GB | 46 s |

So a type-check after any edit costs about 10 GB however the cache looks, and
the flags buy 10 to 20% for up to 2.5x the time. Two at once took the machine to
critical pressure that day, which is why a type-check takes both slots. The
same day a `next dev` server reached an 11 GB footprint: see "Dev servers".

## A type-check with nothing to check

`npm run typecheck:fast` (`scripts/typecheck-fast.mjs`) remembers the
fingerprint of what tsgo reads (HEAD, every tracked change, untracked files,
installed packages, Next's generated route types) after a clean run, and when a
later call finds the same fingerprint it says so and exits 0 without starting
tsgo. On 2026-12-03 one worktree ran it 80 times in a day, mostly minutes apart
with nothing changed; each such run still loaded the whole program (2.7 GB).
`HELM_TYPECHECK_FORCE=1` checks anyway.

## A new worktree's cache

`tsconfig.tsbuildinfo` is listed in `.worktreeinclude`, so the workspace door
copies it into every new worktree. It makes an unchanged tree's re-check cheap
(2.7 GB, 2 s); it does not make the first check after an edit any lighter.

## Dev servers

`npm run dev` (`scripts/dev.mjs`) runs `next dev --turbopack`, the bundler
`npm run build` and production already use; `npm run dev -- --webpack` still
runs webpack. Measured 2026-12-03, one server compiling the same ten Clubhouse
fixture pages (`~/helm-audit-runs/2026-12-03-memory-guard/`), peak footprint
of the server process alone and of every process in its checkout (Turbopack
runs its own workers):

| Bundler | Server process | Whole tree | First fixture page |
| --- | --- | --- | --- |
| webpack | 8.1 GB | 8.4 GB | 17-36 s |
| Turbopack | 3.8 GB | 6.6 GB | 10-17 s |

So Turbopack saves about 2 GB a server and compiles faster; a dev server is
still a 6-8 GB process either way, which is why the next paragraph matters.

A smaller heap for webpack is not a way out: with `--max-old-space-size=4096`
the first page ran out of heap and the server died. Next's own memory restart
(at 80% of a heap it sets to half the machine, 8 GB here) comes too late to
help, which is how one forgotten webpack server reached 11 GB. Switching one
checkout between bundlers can fail its first compile while `.next` holds the
other bundler's output; starting again works.

Before it starts, `npm run dev` stops this machine's dev servers that nobody
has used for an hour (nothing under their `.next/` changed). On a machine with
16 GB (anything up to 20 GiB) it does not start beside another dev server in
use; on a bigger one, not beside two. It names them and exits 1. It also exits 1
while the kernel reports critical memory pressure. `HELM_DEV_FORCE=1` starts it
anyway in both cases. `npm run dev:stop-idle` lists idle servers on demand
(`--apply` stops them).

Why one on 16 GB: measured 2026-12-03 on the owner's Mac
(`~/helm-audit-runs/2026-12-03-computer-health/ram-and-crashes.md`), one
Turbopack server went from 0.9 GB idle to 6.7 GB on its first Clubhouse pages,
while a Safari or Chrome tab on them cost 0.5-1 GB. The browser only triggers
the compile; the server holds the memory. With Claude sessions, OrbStack and a
type-check beside it, that machine ran out of memory: a kernel panic on Nov 30
and two WindowServer watchdog kills on Dec 3, both under memory exhaustion.

On that Mac a launch agent, `~/Library/LaunchAgents/com.helm.dev-stop-idle.plist`,
runs `node scripts/dev-stop-idle.mjs --apply` from the canonical checkout every
hour. It stops dev servers idle for two hours, in any worktree (including ones
still on webpack), and orphaned vitest, tsgo and Playwright processes older
than 30 minutes. Log: `~/Library/Logs/helm/dev-stop-idle.log`. Run it now with
`launchctl kickstart gui/$(id -u)/com.helm.dev-stop-idle`; turn it off with
`launchctl bootout gui/$(id -u)/com.helm.dev-stop-idle`.

The Clubhouse browser suites (`playwright.clubhouse*.config.ts`) and
`scripts/screens/sweep.mjs --start-dev` start their own `next dev --webpack`
with `HELM_DEV_KEEP_ROUTES=1`, which keeps every compiled route in memory: those
were the 8-9 GB servers on 2026-12-03. Locally they refuse to start one
(`scripts/lib/local-browser-guard.mjs`). Run them in CI, which has the same
suites on `workflow_dispatch` (`gh workflow run clubhouse-quality.yml --ref
<branch>`, `clubhouse-journeys.yml`), or point them at a server you already
started (`CH_BASE=http://127.0.0.1:<port>`, or `--base` for the sweep).
`HELM_LOCAL_BROWSER_SUITE=1` lets them start their own. CI is unaffected.

## Stray processes

A vitest, tsgo or Playwright process whose parent died keeps its memory and
does nothing useful. `npm run dev:stop-idle` lists those that have run more than
30 minutes with launchd as their parent (never the user's own Chrome), beside
idle dev servers; `--apply` stops them.

## The build cache trims itself

`next.config.mjs` sets webpack's persistent cache to keep entries for seven days
(the default is sixty) with one in-memory generation. Nothing deletes the cache;
it stops hoarding, and the 8 GB it had grown to on 2026-09-05 shrinks on its
own over a week. `experimental.webpackMemoryOptimizations` lowers the build's
peak on top of that.

## Trial before switching: the Go TypeScript port

`@typescript/native-preview` (`tsgo --noEmit`) is roughly ten times faster than
`tsc` (it is `typecheck:fast` and `check:changed`'s type step); it is not
lighter on memory (about 10 GB at peak, above). It is not the typecheck script yet. To
trial it, run both side by side on a few branches:

```bash
npx tsc --noEmit > /tmp/tsc.txt 2>&1; echo "tsc $?"
npx -p @typescript/native-preview tsgo --noEmit > /tmp/tsgo.txt 2>&1; \
  echo "tsgo $?"
diff <(sort /tmp/tsc.txt) <(sort /tmp/tsgo.txt)
```

Switch the `typecheck` script only once the two agree on every branch
tried, and keep the wrapper: a faster gate still competes with the other
two.
