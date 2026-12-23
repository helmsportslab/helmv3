/**
 * Lighthouse CI configuration — helmv3.
 *
 * No CI job runs it.
 * Reports are written to ~/helm-audit-runs/<date>-lighthouse/ and never
 * uploaded: LHCI's `temporary-public-storage` would publish every report at a
 * public URL.
 *
 * Run locally against any URL:
 *   PREVIEW_URL=https://your-preview.vercel.app npx lhci autorun \
 *     --config=config/lighthouserc.cjs
 *
 * Asserts are split: a11y + CLS are HARD ERRORS (user-visible failures
 * worth blocking on). Perf/best-practices/SEO are WARNINGS so a one-off
 * regression doesn't block deploy — investigate via the artifact.
 */

const os = require('node:os');
const path = require('node:path');

const baseUrl = process.env.PREVIEW_URL || 'http://localhost:3000';

/** Routes to audit. Cover one of each major template:
 *    - landing/marketing  (LCP-sensitive, SEO)
 *    - golf player login  (smallest auth screen — cold path)
 *    - golf signup        (form complexity / a11y)
 *    - baseball login     (parallel surface)
 *
 *  Add a dashboard route once we have a synthetic logged-in fixture
 *  flow (today auth blocks these from Lighthouse).
 */
const urls = [
  `${baseUrl}/`,
  `${baseUrl}/golf/login`,
  `${baseUrl}/golf/signup`,
  `${baseUrl}/baseball/login`,
];

module.exports = {
  ci: {
    collect: {
      url: urls,
      numberOfRuns: 3, // Three runs per URL; lhci uses the median.
      settings: {
        // Throttling profile that approximates a real 4G mobile user
        // on a mid-range Android. Default is "simulated" 3G — way too
        // pessimistic for our actual audience.
        throttlingMethod: 'devtools',
        formFactor: 'mobile',
        screenEmulation: {
          mobile: true,
          width: 412,
          height: 823,
          deviceScaleFactor: 1.75,
          disabled: false,
        },
        // This is Chromium mobile lab evidence. A Safari user-agent string
        // cannot reproduce Safari or Capacitor WKWebView rendering behavior.
      },
    },
    assert: {
      assertions: {
        // Category scores
        'categories:performance': ['warn', { minScore: 0.8 }],
        'categories:accessibility': ['error', { minScore: 0.95 }],
        'categories:best-practices': ['warn', { minScore: 0.9 }],
        'categories:seo': ['warn', { minScore: 0.9 }],

        // Core Web Vitals (hard for the user-visible ones)
        'largest-contentful-paint': ['warn', { maxNumericValue: 2500 }],
        'cumulative-layout-shift': ['error', { maxNumericValue: 0.1 }],
        'total-blocking-time': ['warn', { maxNumericValue: 200 }],
        // Navigation Lighthouse does not exercise the Clubhouse interactions
        // needed for INP. Measure those with clubhouse:perf and field telemetry.

        // Skip the SEO description audit on auth routes — login/signup
        // pages don't need OG descriptions. Re-evaluate per route if
        // SEO becomes a problem.
        'meta-description': 'off',
      },
    },
    upload: {
      // Local files only. `temporary-public-storage` would publish each
      // report at a public URL; keep it off.
      target: 'filesystem',
      outputDir: path.join(os.homedir(), 'helm-audit-runs', `${new Date().toLocaleDateString('en-CA')}-lighthouse`),
    },
  },
};
