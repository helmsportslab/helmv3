import * as Sentry from '@sentry/nextjs';

/** The longest the recorder waits for a quiet moment once the page has loaded. */
const QUIET_WAIT_MS = 4000;

/** Calls `run` once the page's own files are in and the browser has a quiet moment. */
function afterLoad(run: () => void): void {
  const whenQuiet = () => {
    // Safari has no requestIdleCallback: a second after the load, the page has drawn and taken over its buttons.
    if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(run, { timeout: QUIET_WAIT_MS });
    else window.setTimeout(run, 1000);
  };
  if (document.readyState === 'complete') whenQuiet();
  else window.addEventListener('load', whenQuiet, { once: true });
}

/**
 * Fetches the session recorder after the page is up and adds it to the running Sentry client, which decides from its own
 * sample rates whether this visit is recorded (ALL-C11). The caller keeps it out of development and of the iPhone app. A
 * recorder that can't be fetched (offline, or a newer version went out) leaves the visit unrecorded and says nothing.
 * `arrived` runs once it is running, so the person's choice about sharing reaches it.
 */
export function recordOncePageIsUp(arrived: () => void): void {
  afterLoad(() => {
    void import('./replay-recorder')
      .then(({ replayRecorder }) => {
        Sentry.addIntegration(replayRecorder());
        arrived();
      })
      .catch(() => undefined);
  });
}
