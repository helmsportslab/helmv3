import { replayIntegration } from '@sentry/nextjs';

/**
 * Sentry's session replay recorder, in a file of its own so its code (over 100 KB) is never in a page's first files:
 * only `recordOncePageIsUp` imports it, after the page has loaded (ALL-C11). Nothing else may import it, and nothing in
 * the first files may name `replayIntegration` or `getReplay`, because either one brings the whole recorder with it.
 *
 * Privacy: mask every text node and every input value (never capture request/response bodies or auth headers:
 * `networkDetailAllowUrls` is deliberately left unset, so Replay's network tab stays empty rather than risking a captured
 * header). `blockAllMedia: false` is a kept, deliberate choice; `mask` additionally covers roster/recruiting containers by
 * a stable `data-sentry-mask` attribute as defense in depth if `maskAllText` is ever narrowed later.
 */
export function replayRecorder(): ReturnType<typeof replayIntegration> {
  return replayIntegration({
    maskAllText: true,
    maskAllInputs: true,
    blockAllMedia: false,
    mask: ['[data-sentry-mask]'],
  });
}
