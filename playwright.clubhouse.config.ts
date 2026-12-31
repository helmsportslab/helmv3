import { defineConfig, devices } from '@playwright/test';
import path from 'node:path';
import { assertLocalServerAllowed } from './scripts/lib/local-browser-guard.mjs';

// Presentation fixtures require development mode and never authenticate or seed data.
// CH_BASE allows a separately started next dev server. It is not a production audit.
const baseURL = process.env.CH_BASE ?? 'http://127.0.0.1:3100';
// Locally it starts its own server only when asked (HELM_LOCAL_BROWSER_SUITE=1): CI, or CH_BASE, otherwise.
if (!process.env.CH_BASE) assertLocalServerAllowed('The Clubhouse browser suite (playwright.clubhouse.config.ts)');
const visual = process.env.CH_VISUAL === '1';
if (process.env.CH_CAPTURE_DIR && (process.env.CI || visual)) {
  throw new Error('CH_CAPTURE_DIR is for local candidate review only; cannot be combined with CI or visual comparison.');
}
if (visual && !process.env.CH_VISUAL_BASELINES) {
  throw new Error('CH_VISUAL=1 requires CH_VISUAL_BASELINES: a reviewed baseline directory for this OS and browser version. Screenshots are not committed.');
}
export default defineConfig({
  testDir: './e2e',
  testMatch: ['clubhouse-quality.spec.ts', 'clubhouse-playground.spec.ts', 'clubhouse-gate.spec.ts', 'clubhouse-motion-gate.spec.ts', 'clubhouse-pixels.spec.ts', 'clubhouse-ui-check.spec.ts', 'clubhouse-probe-inventory.spec.ts', 'clubhouse-round-entry.spec.ts', 'clubhouse-qualifiers.spec.ts'],
  // Compiles every route the suite opens before the first test (see the setup file); the server keeps them compiled.
  globalSetup: './e2e/clubhouse-quality.setup.ts',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  timeout: 120_000,
  expect: { timeout: 10_000, toHaveScreenshot: { animations: 'disabled', maxDiffPixels: 0 } },
  updateSnapshots: 'none',
  snapshotPathTemplate: path.resolve(process.env.CH_VISUAL_BASELINES ?? '.helm/screenshots/clubhouse/quality-baselines', '{projectName}', '{arg}{ext}'),
  outputDir: 'test-results/clubhouse-quality',
  reporter: [['list'], ['html', { outputFolder: 'playwright-report/clubhouse-quality', open: 'never' }]],
  use: {
    baseURL,
    locale: 'en-US',
    timezoneId: 'America/New_York',
    colorScheme: 'light',
    // A failure's trace keeps the page's DOM, accessibility tree and screen at every step (Playwright 1.63+).
    trace: { mode: 'retain-on-failure', snapshots: { dom: true, aria: true, screen: true } },
    screenshot: 'only-on-failure',
  },
  projects: [
    ...['chromium', 'webkit'].flatMap((browserName) =>
      (['no-preference', 'reduce'] as const).map((reducedMotion) => ({
        name: `${browserName}-${reducedMotion}`,
        testIgnore: ['clubhouse-gate.spec.ts', 'clubhouse-motion-gate.spec.ts', 'clubhouse-pixels.spec.ts', 'clubhouse-ui-check.spec.ts', 'clubhouse-round-entry.spec.ts', 'clubhouse-qualifiers.spec.ts'],
        use: { browserName: browserName as 'chromium' | 'webkit', reducedMotion },
      })),
    ),
    // The presentation gate: what Nick's phone runs, at 390x844 in WebKit, and a desk at 1440x900 in Chromium.
    { name: 'gate-phone', testMatch: 'clubhouse-gate.spec.ts', use: { browserName: 'webkit' as const, viewport: { width: 390, height: 844 } } },
    { name: 'gate-desktop', testMatch: 'clubhouse-gate.spec.ts', use: { browserName: 'chromium' as const, viewport: { width: 1440, height: 900 } } },
    // The motion gate: what animates on each phone gate screen, from its first frame, with and without Reduce Motion (WebKit).
    { name: 'motion-phone', testMatch: 'clubhouse-motion-gate.spec.ts', use: { browserName: 'webkit' as const, viewport: { width: 390, height: 844 } } },
    // Pixel regression on the same screens and sizes as the gate, against baselines from the nightly run on main. The
    // phone renders as the iPhone does (3x, mobile, touch): hairlines are one device pixel, so at 1x they, shadows and
    // type rendering cannot be judged. A new rendering target, not a looser one: the first nightly after it lands
    // records the 3x baselines, and until then a PR's phone comparison (advisory) has none to match.
    { name: 'pixels-phone', testMatch: 'clubhouse-pixels.spec.ts', use: { browserName: 'webkit' as const, viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true } },
    { name: 'pixels-desktop', testMatch: 'clubhouse-pixels.spec.ts', use: { browserName: 'chromium' as const, viewport: { width: 1440, height: 900 } } },
    // The UI check (dsx-09): every live coach and player screen renders, holds its axe record and leaves a screenshot.
    // Phone on the iPhone 17 Pro preset (touch, DPR 3, WebKit: .claude/rules/browsers.md tier W); desk in Chromium.
    { name: 'ui-phone', testMatch: ['clubhouse-ui-check.spec.ts', 'clubhouse-round-entry.spec.ts', 'clubhouse-qualifiers.spec.ts'], use: { ...devices['iPhone 17 Pro'] } },
    { name: 'ui-desktop', testMatch: ['clubhouse-ui-check.spec.ts', 'clubhouse-round-entry.spec.ts', 'clubhouse-qualifiers.spec.ts'], use: { browserName: 'chromium' as const, viewport: { width: 1440, height: 900 } } },
  ],
  webServer: process.env.CH_BASE ? undefined : {
    command: './node_modules/.bin/next dev --webpack --hostname 127.0.0.1 --port 3100',
    // Ready means "the server answers", not "the popup lab has compiled": a static file answers in about 50 ms once the
    // server is up, while the popup lab's first request compiles the app (101 s on two cores, over 180 s on a CI runner on
    // 2026-10-22, which timed this wait out). The setup file compiles the routes, with a timeout and retries of its own.
    url: `${baseURL}/manifest.json`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: {
      NEXT_TELEMETRY_DISABLED: '1',
      HELM_DEV_KEEP_ROUTES: '1',
      // React Grab is a dev overlay, not Clubhouse: its toolbar button fails axe target-size on every screen (12-09).
      HELM_REACT_GRAB: '0',
      NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321',
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'local-presentation-fixture-only',
      NEXT_PUBLIC_SUPABASE_ANON_KEY: 'local-presentation-fixture-only',
    },
  },
});
