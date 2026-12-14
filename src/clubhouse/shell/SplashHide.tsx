import {
  LAUNCH_CEILING_MS,
  LAUNCH_MARK_ATTR,
  LAUNCH_MARK_SELECTOR,
  LAUNCH_MIN_MS,
  launchHandoff,
} from '@/lib/native/helm-launch';

/**
 * The iPhone app's launch comes down as soon as the server's page has painted (A15), not once the app's script has
 * loaded and React has hydrated (CapacitorProvider's hideSplashScreen, which stays as the fallback). The native bridge is
 * in the page from its first byte, so this inline script reaches it straight away. In a browser there is no bridge and
 * it does nothing. It is mounted where a screen first paints: the dashboard shell, the /golf loading skeleton, and every
 * signed-out route in clubhouse/routes/auth.tsx.
 *
 * It is the page's side of the launch hand-off (src/lib/native/helm-launch.ts, owner 2026-12-13: "Turn and hand-off"):
 * it tells the app's launch overlay the page has painted and, on sign in, where the lockup's Helm mark is, so the
 * overlay's mark glides into it. The overlay holds at least SPLASH_MIN_MS from launch; neither side holds past 8s.
 * Binaries from before the overlay keep the SplashScreen splash, which this hides after SPLASH_MIN_MS as before.
 *
 * A copy inside the /golf loading skeleton does nothing while SkyScript's front-door cover hides that skeleton
 * (`html[data-ch-au-boot]`, a hard load of sign in): nothing it paints is seen, so sign in's own copy speaks.
 */
export const SPLASH_MIN_MS = LAUNCH_MIN_MS;

const HIDE = `(function(){try{(${launchHandoff.toString()})(${LAUNCH_MIN_MS},${LAUNCH_CEILING_MS},${JSON.stringify(LAUNCH_MARK_ATTR)},${JSON.stringify(LAUNCH_MARK_SELECTOR)})}catch(e){}})();`;

export function SplashHide() {
  return <script dangerouslySetInnerHTML={{ __html: HIDE }} suppressHydrationWarning />;
}

export const SPLASH_HIDE_SCRIPT = HIDE;
