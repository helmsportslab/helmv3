import os from 'node:os';
import process from 'node:process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bundleAnalyzer from '@next/bundle-analyzer';
import { withSentryConfig } from '@sentry/nextjs/config';
import { imageRemotePatterns } from './src/lib/security/image-remote-patterns.mjs';
import { localSupabaseConnectSrc } from './src/lib/security/local-supabase-csp.mjs';
import { supabaseConnectSrc, supabaseFrameSrc } from './src/lib/security/supabase-csp.mjs';
import { clubhousePreviewHeaders } from './src/lib/security/clubhouse-preview-headers.mjs';
import { buildSentryBuildOptions } from './src/lib/sentry-build-options.mjs';

const projectRoot = path.dirname(fileURLToPath(import.meta.url));


// `--localstorage-file` is a Node 22+ flag (experimental webstorage).
// Node 20 exits with "is not allowed in NODE_OPTIONS" the moment Next
// spawns a worker that inherits this env. Every CI job pins Node 24 now
// (ci.yml `node-version: 24`; CircleCI `cimg/node:24.21`) — this comment
// said the GitHub Actions build job "currently uses" Node 20 long after it
// stopped — but a contributor's machine or a future runner may not, so the
// guard stays: skip the setup on older Node and let the build go through.
// SSR localStorage shims aren't required for the production bundle to
// compile.
const nodeMajor = parseInt(process.versions.node.split('.')[0] ?? '0', 10);
if (nodeMajor >= 22) {
  const localStorageOption = `--localstorage-file=${path.join(os.tmpdir(), 'helmv3-localstorage')}`;
  const existingNodeOptions = process.env.NODE_OPTIONS ?? '';
  const hasLocalStorageOption = existingNodeOptions.includes('--localstorage-file');
  const hasLocalStorageValue = /--localstorage-file=\S+/.test(existingNodeOptions);

  if (hasLocalStorageOption && !hasLocalStorageValue) {
    process.env.NODE_OPTIONS = existingNodeOptions
      .replace(/--localstorage-file(=\S+)?/, localStorageOption)
      .trim();
  } else if (!hasLocalStorageOption) {
    process.env.NODE_OPTIONS = `${existingNodeOptions} ${localStorageOption}`.trim();
  }
}

const withBundleAnalyzer = bundleAnalyzer({
  enabled: process.env.ANALYZE === 'true',
});

// Vercel supplies the commit SHA while it builds the release, but that system
// variable is not guaranteed to be present in every serverless invocation.
// Bake the same release value into the application bundle so runtime Sentry
// events carry the release that owns their uploaded source maps.
const sentryRelease = process.env.NEXT_PUBLIC_SENTRY_RELEASE || process.env.VERCEL_GIT_COMMIT_SHA;

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Helm owns its agent instructions; dev startup must not rewrite them.
  agentRules: false,
  // A phone on the same network can load the dev server for real-device checks (Safari on iPhone) when the host is
  // named explicitly: HELM_DEV_LAN_ORIGIN=192.168.x.y npm run dev. Dev only; production ignores allowedDevOrigins.
  allowedDevOrigins: ['127.0.0.1', ...(process.env.HELM_DEV_LAN_ORIGIN ? [process.env.HELM_DEV_LAN_ORIGIN] : [])],
  // Browser suites that drive `next dev` (playwright.clubhouse*.config.ts and their workflows) set HELM_DEV_KEEP_ROUTES=1 so a
  // compiled route stays compiled for the whole run. By default a route idle for 60s is disposed and compiled again on its next
  // request, and each of those builds sends a hot update that can reload a page still open in the browser, under a test's
  // click (clubhouse-quality.yml, 2026-10-15: "Clicking the checkbox did not change its state"). Dev only.
  ...(process.env.HELM_DEV_KEEP_ROUTES === '1' ? { onDemandEntries: { maxInactiveAge: 24 * 60 * 60 * 1000, pagesBufferLength: 1000 } } : {}),
  reactStrictMode: true, // Enable to catch potential issues
  // Don't advertise the framework in an X-Powered-By header.
  poweredByHeader: false,

  // The dev server logs every server action with its arguments by default,
  // which writes sign-in passwords (loginAction) into the terminal and any
  // captured dev log. Keep the arguments out.
  logging: {
    serverFunctions: false,
  },

  // Type errors block the build. Keep this honest.
  typescript: {
    ignoreBuildErrors: false,
  },

  turbopack: {
    root: projectRoot,
  },

  compiler: {
    // Remove console logs in production for cleaner logs
    // Keep error and warn for debugging production issues
    removeConsole: process.env.NODE_ENV === 'production' ? {
      exclude: ['error', 'warn'],
    } : false,
  },

  // Expose deployment target to the browser bundle (preview vs production).
  env: {
    NEXT_PUBLIC_VERCEL_ENV: process.env.VERCEL_ENV || process.env.NODE_ENV || 'development',
    NEXT_PUBLIC_SENTRY_RELEASE: sentryRelease || '',
    // Settings' Version row on the web: the day this release was built. A local build has no release, so no day.
    NEXT_PUBLIC_BUILD_DAY: sentryRelease ? new Date().toISOString().slice(0, 10) : '',
  },

  // Allow images from this project's Supabase public storage only (plus a
  // loopback stack, only when NEXT_PUBLIC_SUPABASE_URL is loopback). No
  // `**.supabase.co` wildcard: see src/lib/security/image-remote-patterns.mjs
  // (GHSA-cjq9-62q9-8jv4, image-optimizer SSRF).
  images: {
    remotePatterns: imageRemotePatterns(),
    formats: ['image/avif', 'image/webp'], // Enable modern image formats
    deviceSizes: [640, 750, 828, 1080, 1200, 1920, 2048, 3840], // Responsive image sizes
    imageSizes: [16, 32, 48, 64, 96, 128, 256, 384], // Smaller image sizes
    qualities: [72, 75, 95], // Next 16 requires every <Image quality> value to be listed
    minimumCacheTTL: 60, // Cache images for 60 seconds
  },

  // Bridge Premium Phase 5 (Engineering OS, PR #1790): the /admin/engineering
  // page's read models (src/lib/admin/engineering/{blast-radius,charter,
  // decision-inbox}.ts) call `readFile(join(process.cwd(), '<repo path>'))`
  // against these five repo files at request time. Next's build-time file
  // tracer only follows the static import graph to decide what a route's
  // serverless function bundle carries — a computed `readFile` argument is
  // invisible to it, so without an explicit include here the panels would
  // read `unconfigured` in production forever even once the underlying
  // migration/World-Model PRs land, because the files were traced OUT of the
  // bundle despite being present in the Vercel upload (see the matching
  // carve-out in .vercelignore's docs/ exclusion — being uploaded and being
  // traced into the function bundle are two different gates, and this repo
  // was missing the second one). Paths are relative to next.config.mjs
  // (= the repo root, matching `process.cwd()` at runtime in this app).
  outputFileTracingIncludes: {
    // `drift-inputs.ts` (`src/lib/admin/database/drift-inputs.ts`) reads three
    // things off disk at request time for /admin/database's schema-drift
    // diagnosis: the migrations directory listing plus each .sql file, the
    // HELD register, and the GENERATED types file. The last one is the
    // non-obvious member — `src/lib/types/database.ts` is imported for its
    // types everywhere, but this reads it as TEXT, and a type-only import is
    // erased at build time, so nothing would otherwise put the file in the
    // bundle. Without these entries both drift axes report `unknown` in a
    // deployed Bridge, which is honest but useless.
    //
    // VERIFIED, not assumed: being uploaded and being traced into the
    // function bundle are two different gates, and this repo only enforces
    // the first (check-vercelignore-coverage asks whether must-ignore paths
    // stay OUT; nothing asserts traced files get IN). Each path below was
    // run through that script's own matcher and survives .vercelignore.
    '/admin/database': [
      './supabase/migrations/*.sql',
      './supabase/migrations/HELD.md',
      './src/lib/types/database.ts',
    ],
    '/admin/engineering': [
      './docs/generated/WORLD_MODEL.json',
      './docs/generated/contracts/**',
      './docs/generated/janitor-findings.json',
      './supabase/migrations/HELD.md',
      './config/mutation-gate.json',
    ],
    // `read-model.ts` (`src/lib/admin/release-intel/read-model.ts`) reads
    // these three files via `readFileSync` at request time for
    // /admin/deploys' Release intelligence panel — same gap as the two
    // entries above: nothing traces a computed `readFileSync` argument into
    // the bundle without an explicit include here.
    '/admin/deploys': [
      './memory/operations/release-queue.yml',
      './memory/registry.yml',
      './docs/generated/WORLD_MODEL.json',
    ],
  // `held-migrations.ts` (`src/lib/admin/command-deck/held-migrations.ts`)
  // reads `supabase/migrations/HELD.md` via `fs` at request time from
  // `/admin` — output file tracing only bundles files it can see imported
  // or explicitly listed here, so a Vercel serverless function is not
  // otherwise guaranteed to ship a plain markdown file read this way. If
  // this glob is ever wrong, `held-migrations.ts`'s own `fetchHeldMigrations`
  // still degrades safely (any read failure returns `null`, and
  // `buildDecisionInbox` treats that as `readable: false`, never an empty
  // all-clear inbox) — this entry closes the gap, it isn't load-bearing for
  // correctness.
    '/admin': ['./supabase/migrations/HELD.md'],
    // The Bridge spaces read the same HELD register through `held-migrations.ts` (Today's "waiting on you", Ship's
    // "next to ship", Desk's queue). The `/admin` entry above covers only `/admin` itself, not `/admin/spaces/*`.
    // A failed read still renders "could not be read", never zero.
    '/admin/spaces/today': ['./supabase/migrations/HELD.md'],
    '/admin/spaces/ship': ['./supabase/migrations/HELD.md'],
    '/admin/spaces/desk': ['./supabase/migrations/HELD.md'],
    // `graph-server.ts` (`src/lib/admin/clubhouse/graph-server.ts`) reads the
    // Bridge graph via `readFileSync` when POST /api/ch/signal resolves a
    // batch: the same dynamic-read gap as above, carved back into the upload
    // in .vercelignore.
    '/api/ch/signal': ['./docs/clubhouse/generated/bridge-graph.json'],
    // The Bridge's Clubhouse screens (B02-B05, B12) and the ⌘K graph search
    // read the same file through the same loader.
    '/admin/clubhouse': ['./docs/clubhouse/generated/bridge-graph.json'],
    '/admin/clubhouse/**': ['./docs/clubhouse/generated/bridge-graph.json'],
    '/api/admin/clubhouse/search': ['./docs/clubhouse/generated/bridge-graph.json'],
    // The read-only Duet door (plan §9.2): packs and drift are built from it too.
    '/api/admin/clubhouse/duet/**': ['./docs/clubhouse/generated/bridge-graph.json'],
  },

  // Bound the webpack production build and let its persistent cache trim
  // itself. Measured 2026-09-05: nine build workers by default and an 8 GB
  // .next/cache/webpack that kept entries for sixty days. Seven days and one
  // in-memory generation means nothing is deleted by hand; the cache stops
  // hoarding. See docs/operations/GATES.md.
  // `npm run build` uses Turbopack (`next build --turbopack`), which ignores
  // this hook and `experimental.webpackMemoryOptimizations`; both stay for the
  // `npm run build:webpack` fallback. Turbopack keeps its own build cache in
  // .next/cache/turbopack (experimental.turbopackFileSystemCacheForBuild,
  // on by default in Next 16.3).
  webpack(config) {
    if (config.cache && config.cache.type === 'filesystem') {
      config.cache.maxAge = 7 * 24 * 60 * 60 * 1000;
      config.cache.maxMemoryGenerations = 1;
    }
    return config;
  },

  // Experimental features
  experimental: {
    // Dev only: records each App Router request's render timeline, server fetches and cache hits, which an agent
    // reads through next-devtools (`nextjs_call` -> `get_request_insights`). See the ux-check skill.
    requestInsights: process.env.NODE_ENV === 'development',
    // Build workers and memory, bounded for a shared machine (see the webpack
    // hook above and docs/operations/GATES.md).
    cpus: 3,
    webpackMemoryOptimizations: true,
    // `next build` type-checks by running the `typescript` package's own `tsc`
    // CLI in a separate process instead of Next's in-process API checker. That
    // makes the build's check identical to `npm run typecheck` (the two disagreed
    // before: 2026-12-09, the API checker failed on code `tsc` passed), and the
    // check's memory leaves the build process. When `typescript` itself moves to
    // 7.x (blocked on typescript-eslint, which needs the TS 6 API), this flag is
    // what lets `next build` use it.
    useTypeScriptCli: true,
    // Client router cache: left at Next's defaults (dynamic 0s, static
    // 300s). A 30s dynamic stale time (Clubhouse native-feel audit P0-2)
    // applied app-wide and let Fairway, Baseball and Lift Lab show data up to
    // 30s old on a revisit (#2189). The Clubhouse tabs get their instant
    // switch from a full prefetch instead (held for the static 300s), which
    // they refresh in place past 30s: shell/use-prefetch-tabs.ts.
    // Enable server actions.
    // bodySizeLimit must cover the largest Server Action payload. Recruit
    // documents no longer pass a File through an action (they upload straight
    // to Storage on a signed URL), but other uploads still do: team documents
    // (uploadGolfDocument, uploadNewVersion, 25 MB bucket), baseball documents,
    // expense receipts (10 MB) and admin screenshots. Lowering this would make
    // those fail at Next's limit instead of the platform's, so it stays until
    // they move to signed uploads too. On Vercel the platform's own ~4.5 MB
    // request limit applies first regardless of this value.
    serverActions: {
      bodySizeLimit: '26mb',
    },
    // Optimize package imports
    optimizePackageImports: [
      'recharts',
      'date-fns',
      'motion',
      '@supabase/supabase-js',
      'lucide-react',
      'zod',
      '@radix-ui/react-dialog',
      '@dnd-kit/core',
      '@dnd-kit/sortable',
    ],
  },

  // Webpack optimizations
  // Let Next.js handle splitChunks — its default strategy creates granular,
  // route-specific chunks instead of one monolithic vendor bundle.
  // The previous custom config forced ALL node_modules into a single ~3MB
  // "vendor" chunk, causing render-blocking on mobile devices.

  // ==========================================================================
  // GOLF LEGACY SHIM ROUTES — React #310 "Rendered more hooks than during the
  // previous render" stability fix (2026-07-22).
  // ----------------------------------------------------------------------------
  // Reproduced live on prod: client-navigating (next/link, router.push) INTO a
  // bare Server Component page whose entire body is a redirect()/
  // permanentRedirect() call crashes Next's internal app-router Router
  // component. Root cause lives inside Next's RSC-transition reconciliation for
  // that specific shape of route (render-nothing-but-redirect), not app code.
  //
  // Fix: intercept these paths at the FRAMEWORK ROUTING LAYER (this function),
  // which Next resolves before any page ever renders — for BOTH hard
  // navigations (URL bar, bookmark, external link) AND soft/client navigations
  // (next/link, router.push). App Router "soft" transitions still issue a real
  // HTTP request for the RSC payload, and `redirects()` is evaluated at the
  // router-utils layer ahead of the filesystem/page match — see
  // node_modules/next/dist/server/lib/router-utils/resolve-routes.js (no
  // RSC-specific branch skips it) and node_modules/next/dist/docs/01-app/
  // 03-api-reference/05-config/01-next-config-js/redirects.md ("Redirects are
  // checked before the filesystem"). The affected page never renders, so the
  // crash class cannot occur for any of these routes again.
  //
  // The page.tsx shims for the golf dashboard entries below (hub, my-insights,
  // my-development, my-standing, my-game-profile, development,
  // analytics/coachhelm, players/:playerId and coachhelm/genome/:playerId)
  // were DELETED in plan phase 7b: this config is now the only implementation
  // of those redirects. Several server actions still call revalidatePath()
  // against those exact paths (development.ts, drills.ts, alerts.ts,
  // insight-management.ts); revalidating a path that has no page is a harmless
  // no-op, so those calls were left alone. The players/:playerId and
  // coachhelm/genome/:playerId segments keep their layout.tsx (Clubhouse
  // aliases, see src/clubhouse/__tests__/alias.test.ts).
  //
  // QUERY-STRING PASSTHROUGH — VERIFIED behavior (read directly from
  // prepareDestination() in next/dist/shared/lib/router/utils/
  // prepare-destination.js): for every redirects() entry, Next merges
  // `{ ...originalRequestQuery, ...destinationOwnQuery }` — every query param
  // on the ORIGINAL request is automatically carried over to the destination
  // UNLESS the destination string itself already sets that same key, in which
  // case the destination's own value wins (this is unconditional — it does not
  // depend on `appendParamsToQuery`, which only governs unmatched *path*
  // segment params, not the query string). This is exactly the manual
  // forwarding the patterns/alerts/insights/development shims below used to
  // hand-roll (see their page.tsx doc comments for the pre-existing behavior
  // this reproduces) — the destinations here rely on the automatic merge
  // instead of reimplementing it. Also documented in next/dist/docs/01-app/
  // 03-api-reference/05-config/01-next-config-js/redirects.md: "When a
  // redirect is applied, any query values provided in the request will be
  // passed through to the redirect destination."
  // ==========================================================================
  async redirects() {
    return [
      // What people type for the live demo. The query goes along, so an invite's ?ref= still fills in the address.
      { source: '/demo', destination: '/golf/demo', permanent: false },
      {
        // The legacy GolfHelm admin console. Helm Bridge (`/admin`) is the
        // admin dashboard now, so nothing should land here — a super-admin
        // backing out of the Coach CRM was being dropped onto this page
        // instead of the Bridge.
        //
        // EXACT path only. `/golf/admin/crm` and `/golf/admin/demo-sessions`
        // are still live and are NOT part of this redirect; a `/:path*` source
        // here would take the CRM down with it.
        //
        // Deliberately not permanent: a 308 is cached hard by browsers, and
        // this is a product decision that may be revisited. The old page.tsx
        // stays in the tree so reverting is a one-line change.
        source: '/golf/admin',
        destination: '/admin',
        permanent: false,
      },
      {
        source: '/golf/dashboard/hub',
        destination: '/golf/dashboard',
        permanent: false, // shim used redirect(), not permanentRedirect()
      },
      // ─── Fairway retirement (owner, 2026-11-14) ─────────────────────────
      // Fairway-era addresses whose screen is the same Clubhouse place for a
      // coach and a player: their route folders only redirected
      // (redirectToClubhouse), so they are config redirects now and old
      // bookmarks, notifications and emails keep working. Addresses that go
      // somewhere different per role (team, roster/[id], coachhelm/chat, …)
      // keep their layout redirect, because config has no session.
      // Not permanent: a 308 is cached hard by browsers.
      {
        // Tasks, Announcements, Documents and Travel are Team Hub tabs. A
        // notification's ?task=<id> passes through, so Team Hub scrolls to it.
        source: '/golf/dashboard/tasks',
        destination: '/golf/dashboard/team-hub?tab=tasks',
        permanent: false,
      },
      {
        source: '/golf/dashboard/announcements',
        destination: '/golf/dashboard/team-hub?tab=ann',
        permanent: false,
      },
      {
        source: '/golf/dashboard/documents',
        destination: '/golf/dashboard/team-hub?tab=docs',
        permanent: false,
      },
      {
        source: '/golf/dashboard/travel',
        destination: '/golf/dashboard/team-hub?tab=travel',
        permanent: false,
      },
      {
        // My qualifiers is retired (owner, 2026-11-11): one Qualifiers page,
        // with the player's own listed first.
        source: '/golf/dashboard/my-qualifiers',
        destination: '/golf/dashboard/qualifiers',
        permanent: false,
      },
      {
        // Team stats is Stats (GAP-R-10, 15 Nov 2026): one address for one
        // screen. A coach lands on the team view and a player on their own
        // Stats, as the old page did; ?area= (and every other key) passes
        // through, so a saved area link still opens that area.
        source: '/golf/dashboard/stats/team',
        destination: '/golf/dashboard/stats',
        permanent: false,
      },
      {
        // A round's review is the round page.
        source: '/golf/dashboard/rounds/:id/review',
        destination: '/golf/dashboard/rounds/:id',
        permanent: false,
      },
      {
        source: '/golf/dashboard/my-insights',
        destination: '/golf/dashboard/coachhelm',
        permanent: false, // shim used redirect()
      },
      {
        source: '/golf/dashboard/my-development',
        destination: '/golf/dashboard/coachhelm?view=development',
        permanent: true, // shim used permanentRedirect()
      },
      {
        source: '/golf/dashboard/my-standing',
        destination: '/golf/dashboard/coachhelm?view=standing',
        permanent: true,
      },
      {
        source: '/golf/dashboard/my-game-profile',
        destination: '/golf/dashboard/coachhelm?view=profile',
        permanent: true,
      },
      {
        // Original shim always force-set `view`/`filter`, overriding a stray
        // incoming ?view=/?filter= on collision — the automatic query merge
        // above reproduces that exactly, since the destination's own query
        // values always win over the original request's.
        source: '/golf/dashboard/patterns',
        destination: '/golf/dashboard/intelligence?view=signals&filter=patterns',
        permanent: true,
      },
      {
        // Preserves e.g. FocusAreaCard's ?id=<insightId> deep-link automatically.
        source: '/golf/dashboard/alerts',
        destination: '/golf/dashboard/intelligence?view=signals&filter=alerts',
        permanent: true,
      },
      {
        // Preserves ?id=<insightId> deep-link automatically.
        source: '/golf/dashboard/insights',
        destination: '/golf/dashboard/intelligence?view=signals&filter=insights',
        permanent: true,
      },
      {
        // ?player=<id> (FingerprintHero, TeamStatsBoard "Prescribe drill",
        // FairwayPlayerInsight, GenomeDetailView, FairwayEffectiveness) passes
        // through automatically, landing on ?view=players&player=<id>; with no
        // ?player= it lands on the bare ?view=players list — matching both
        // branches of the original shim's conditional.
        source: '/golf/dashboard/development',
        destination: '/golf/dashboard/intelligence?view=players',
        permanent: true,
      },
      {
        source: '/golf/dashboard/analytics/coachhelm',
        destination: '/golf/dashboard/intelligence?view=effectiveness',
        permanent: true,
      },
      {
        // Dynamic segment. No literal sibling route exists under
        // /golf/dashboard/players/ besides the [playerId] dynamic segment
        // itself (players/[playerId]/game and .../genome are two segments
        // deeper, so "no nested paths" path matching can't collide with them)
        // — unlike the genome shim below, no exclusion is needed here.
        source: '/golf/dashboard/players/:playerId',
        destination: '/golf/dashboard/players/:playerId/game',
        permanent: false, // shim used redirect()
      },
      {
        // MUST exclude the literal sibling route
        // /golf/dashboard/coachhelm/genome/compare (a real static page) — path
        // matching without a wildcard treats "compare" as just another valid
        // :playerId value, so without this negative-lookahead the rule would
        // ALSO fire for `.../genome/compare`, sending it to the nonsensical
        // `/golf/dashboard/players/compare/genome` and breaking Genome Compare.
        source: '/golf/dashboard/coachhelm/genome/:playerId((?!compare$)[^/]+)',
        destination: '/golf/dashboard/players/:playerId/genome',
        permanent: false, // shim used redirect()
      },

      // ─── Bridge consolidation: retired /admin routes ────────────────────
      // The 30→19 nav fold. Each of these had a `page.tsx` that has been
      // deleted; its surface now lives as a `?view=` on the destination.
      //
      // KEPT IN SYNC BY TEST, not by discipline: this config is `.mjs` and
      // cannot import the typed table in `src/lib/admin/retired-routes.ts`,
      // so `src/test/lib/admin/admin-redirects.test.ts` reads BOTH and fails
      // if either grows an entry the other lacks. A retired route with no
      // redirect is a dead bookmark, which is the one outcome this fold is
      // not allowed to produce.
      //
      // ALL `permanent: false` — see that module's header. A 308 would be
      // cached effectively forever, and this is an organisational judgement
      // that must stay revertible in code.
      //
      // `/admin/errors/<fingerprint>` is deliberately absent and never moves:
      // it is stored in `rca_analysis` rows and matched by the repair
      // contract's PR-body regex.
      {
        // Ordered before the bare `/admin/lenses/users` rule below: Next
        // matches in array order, and the detail route must not be swallowed
        // by the directory rule.
        source: '/admin/lenses/users/:id',
        destination: '/admin/users/:id?view=journey',
        permanent: false,
      },
      { source: '/admin/lenses/users', destination: '/admin/users', permanent: false },
      { source: '/admin/lenses/golf', destination: '/admin/golf?view=journey', permanent: false },
      { source: '/admin/lenses/baseball', destination: '/admin/baseball?view=journey', permanent: false },
      { source: '/admin/lenses/lifting', destination: '/admin/lifting?view=flow', permanent: false },
      { source: '/admin/lenses/teams', destination: '/admin/teams?view=ekg', permanent: false },

      // Step 4. Two more tabs that were framings of a subject that already had
      // one: the change-to-proof Work Log over the SAME PR feed as /admin/work,
      // and Qualifier Logic, which is a golf rules question.
      { source: '/admin/work-log', destination: '/admin/work?view=proof', permanent: false },
      { source: '/admin/qualifiers', destination: '/admin/golf?view=qualifiers', permanent: false },

      // Step 5. Reliability and Self-heal fold into Incidents as views.
      //
      // The `?feature=` rule MUST come first (Next matches in array order).
      // /admin/reliability?feature=<key> selected a constellation node; a
      // blanket rule would drop the param and land on the queue with nothing
      // selected — a redirect that appears to work and silently loses the one
      // thing the link was carrying. `?feature=` is shared vocabulary on
      // /admin/errors (parseErrorsFilters reads the same FeatureKey), so the
      // param still means what it meant.
      {
        source: '/admin/reliability',
        has: [{ type: 'query', key: 'feature' }],
        destination: '/admin/errors?view=sources&feature=:feature',
        permanent: false,
      },
      { source: '/admin/reliability', destination: '/admin/errors?view=sources', permanent: false },
      { source: '/admin/self-heal', destination: '/admin/errors?view=loop', permanent: false },
      { source: '/admin/slo', destination: '/admin/health?view=budgets', permanent: false },

      // Step 6. Billing's page is deleted, not folded — it had nothing to fold
      // into. Overview is where an operator who typed this URL should land.
      { source: '/admin/billing', destination: '/admin/spaces/today', permanent: false },
    ];
  },

  // Headers for caching and security
  async headers() {
    return clubhousePreviewHeaders([
      // Security headers for all routes
      {
        source: '/:path*',
        headers: [
          // Prevent clickjacking
          {
            key: 'X-Frame-Options',
            value: 'DENY',
          },
          // Prevent MIME sniffing
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          // The legacy XSS auditor is removed from modern browsers, and where it
          // still exists it can be abused to leak data; '0' turns it off (OWASP).
          // The CSP below is the real XSS defence.
          {
            key: 'X-XSS-Protection',
            value: '0',
          },
          // Referrer policy
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
          // Permissions policy. Geolocation is allowed for this origin only: Settings' course location asks for the device's
          // position once (src/clubhouse/screens/settings/course-location.tsx, locateHere), and `geolocation=()` refused it in
          // Chromium ("disabled in this document by permissions policy"; checked 2026-12-16). Camera and microphone stay off:
          // photos and videos come through <input type="file" capture>, which this policy does not govern.
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=(self)',
          },
          // Enable JS profiling for Sentry
          {
            key: 'Document-Policy',
            value: 'js-profiling',
          },
          // HTTP Strict Transport Security (HSTS)
          // Forces HTTPS connections and prevents SSL stripping attacks
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=63072000; includeSubDomains; preload',
          },
          // Content Security Policy
          // SECURITY: 'unsafe-eval' is only for development (Next.js hot reload,
          // React dev tooling); production builds never send it.
          // 'unsafe-inline' stays for scripts and styles: this app has no
          // nonce plumbing (src/proxy.ts sets no nonce and the layout reads
          // none), and a per-request nonce makes every page dynamic. Dropping
          // it means adding both, so it is a separate piece of work.
          // The form directive blocks a form from posting to another origin
          // (Chrome also applies it to a redirect that follows the post). No
          // form in src/ posts off-site; server actions submit through fetch.
          //
          // ANALYTICS HOSTS. src/app/layout.tsx mounts PostHogProvider and
          // DatadogProvider; both initialise client-side whenever their
          // NEXT_PUBLIC_* keys are set outside localhost, and both then POST
          // to hosts that until 2026-09-01 appeared nowhere in the connect
          // directive below, so every capture was blocked by this very header.
          // Each host is justified by the INSTALLED SDK's own routing, and the
          // exact list is pinned by
          // src/lib/security/__tests__/analytics-csp-hosts.test.ts:
          //
          //   us.i.posthog.com (connect) — posthog-js `api_host`, the default
          //     in PostHogProvider.tsx; events, flags and recordings post here.
          //   us-assets.i.posthog.com (script AND connect) — posthog-js derives
          //     it from api_host (utils/request-router.js) and injects <script>
          //     tags from it for the remote config and the lazy recorder /
          //     surveys bundles (entrypoints/external-scripts-loader.js), then
          //     falls back to a plain GET of /array/<token>/config from the
          //     same host when the script yields no config (remote-config.js).
          //   browser-intake-datadoghq.com (connect) — @datadog/js-core
          //     buildEndpointUrl() (SDK v7) for the default site datadoghq.com;
          //     RUM, Logs and Session Replay all post to this one bare host. NO
          //     wildcard: the SDK reaches a SUBDOMAIN of it only for
          //     remoteConfigurationId or profiling (profilingSampleRate > 0),
          //     neither of which src/lib/datadog/index.ts sets. Set one and
          //     add its host by name.
          //
          // A non-default NEXT_PUBLIC_POSTHOG_HOST or NEXT_PUBLIC_DD_SITE needs
          // its host added here too, or it is blocked the same way.
          //
          // Do not write the literal directive names in this comment: the CSP
          // tests under src/lib/security/__tests__/ locate each directive by
          // its first occurrence in this file.
          {
            key: 'Content-Security-Policy',
            value: `
              default-src 'self';
              script-src 'self' 'unsafe-inline' ${process.env.NODE_ENV === 'production' ? '' : "'unsafe-eval'"} https://cdn.jsdelivr.net https://cdnjs.cloudflare.com https://va.vercel-scripts.com https://us-assets.i.posthog.com blob:;
              style-src 'self' 'unsafe-inline' https://fonts.googleapis.com;
              img-src 'self' data: https: blob:;
              font-src 'self' data: https://fonts.gstatic.com;
              connect-src 'self' ${supabaseConnectSrc()} https://*.sentry.io https://*.ingest.sentry.io https://*.ingest.us.sentry.io https://cdnjs.cloudflare.com https://va.vercel-scripts.com https://vitals.vercel-analytics.com https://us.i.posthog.com https://us-assets.i.posthog.com https://browser-intake-datadoghq.com ws://localhost:* wss://localhost:* ws://127.0.0.1:* wss://127.0.0.1:*${localSupabaseConnectSrc()};
              media-src 'self' data:;
              worker-src 'self' blob:;
              frame-src 'self' ${supabaseFrameSrc()} blob: data:;
              frame-ancestors 'none';
              base-uri 'self';
              object-src 'none';
              form-action 'self';
            `.replace(/\s{2,}/g, ' ').trim(),
          },
        ],
      },
      // Never cache the service worker — browsers must always fetch the latest
      {
        source: '/sw.js',
        headers: [
          {
            key: 'Cache-Control',
            value: 'no-cache, no-store, must-revalidate',
          },
        ],
      },
      // Apple's associated-domains file (applinks + webcredentials) has no
      // extension, so it was served as application/octet-stream. Apple asks
      // for application/json.
      {
        source: '/.well-known/apple-app-site-association',
        headers: [
          {
            key: 'Content-Type',
            value: 'application/json',
          },
        ],
      },
      // Cache headers for public/ images. These file names are NOT
      // content-hashed (Helm-Logo-New-Main.png, hero-golf.jpg), so `immutable`
      // with a one-year max-age meant a replaced logo never reached returning
      // visitors. A day, then a week of stale-while-revalidate. Hashed build
      // output under /_next/static keeps Next's own immutable header.
      {
        source: '/:all*(svg|jpg|jpeg|png|gif|ico|webp|avif)',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=86400, stale-while-revalidate=604800',
          },
        ],
      },
    ], process.env.NODE_ENV);
  },
};

// Skip Sentry webpack plugin in dev — it adds build overhead without benefit
// Sentry still works in dev via instrumentation.ts, just without source map uploads
const isDev = process.env.NODE_ENV === 'development';

// The installed @sentry/nextjs (10.71.0) withSentryConfig has exactly two
// parameters — (nextConfig, sentryBuildOptions) — confirmed against both the
// type declaration and the runtime source
// (node_modules/@sentry/nextjs/build/cjs/config/withSentryConfig/index.js:6).
// This used to be called with three positional arguments; the third was
// silently discarded (JS never binds an extra call-site argument to
// anything), which meant six real options — including the ad-blocker-safe
// tunnel route and automatic Vercel Cron Monitor check-ins — had zero
// effect regardless of their values. See
// docs/observability/SENTRY_PHASE_A_FINDINGS.md §(h) and
// src/lib/sentry-build-options.mjs (the extracted, unit-tested merged
// options object).
export default isDev
  ? withBundleAnalyzer(nextConfig)
  : withSentryConfig(
      withBundleAnalyzer(nextConfig),
      buildSentryBuildOptions({
        org: process.env.SENTRY_ORG,
        project: process.env.SENTRY_PROJECT,
        authToken: process.env.SENTRY_AUTH_TOKEN,
        release: {
          name: sentryRelease,
          setCommits: {
            auto: true,
            // Don't fail the build if no GitHub integration is wired up yet —
            // commits will populate once that integration is installed.
            ignoreMissing: true,
            ignoreEmpty: true,
          },
          // Notify Sentry when a deployment to a given environment finishes
          // so release adoption metrics work.
          deploy: {
            env: process.env.VERCEL_ENV || process.env.NODE_ENV || 'production',
          },
        },
        // Identifies first-party bundles for `thirdPartyErrorFilterIntegration`
        // (src/instrumentation-client.ts): at build time this key gets
        // injected by the SDK's Turbopack loader (`npm run build`, which runs
        // `next build --turbopack`) or forwarded to @sentry/webpack-plugin's
        // `moduleMetadata` / `applicationKey` option (`npm run build:webpack`),
        // tagging every first-party module with
        // `_sentryModuleMetadata`.
        // MUST match the `filterKeys` array passed to
        // thirdPartyErrorFilterIntegration exactly — pinned together by
        // src/lib/security/__tests__/sentry-application-key.test.ts, which
        // greps this literal directly out of THIS file's raw text (not out of
        // sentry-build-options.mjs, which only supplies the default for
        // callers that don't pass their own — see that module's header).
        // Verified field location: `applicationKey` is a TOP-LEVEL key of
        // `SentryBuildOptions`, not nested under `_experimental` —
        // node_modules/@sentry/nextjs/build/types/config/types.d.ts. Only
        // takes effect in production builds: withSentryConfig itself is
        // skipped in dev (the `isDev` branch below).
        applicationKey: 'helm-web',
      })
    );
