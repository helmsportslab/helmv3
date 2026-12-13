/**
 * The iPhone app's launch splash comes down as soon as the server's page has painted (A15), not once the app's script has
 * loaded and React has hydrated (CapacitorProvider's hideSplashScreen, which stays as the fallback). The native bridge
 * is in the page from its first byte, so this inline script reaches the SplashScreen plugin through it, two frames after
 * it runs: the first frame with the page on it. In a browser there is no bridge and it does nothing.
 *
 * Never before the launch's two seconds (owner, 2026-12-13: "an ivory screen with the ship wheel logo that lasts 2
 * seconds then the sign in screen"): the page's clock starts after the app was tapped, so waiting until it reads
 * SPLASH_MIN_MS keeps the ivory screen up at least that long. The native auto-hide (capacitor.config.ts) usually gets
 * there first; this is then a no-op.
 */
export const SPLASH_MIN_MS = 2000;

const HIDE = `(function(){try{var c=window.Capacitor;if(!c||!c.isNativePlatform||!c.isNativePlatform()||!c.nativePromise)return;var w=Math.max(0,${SPLASH_MIN_MS}-((window.performance&&performance.now())||0));setTimeout(function(){requestAnimationFrame(function(){requestAnimationFrame(function(){c.nativePromise('SplashScreen','hide',{fadeOutDuration:250}).catch(function(){});});});},w);}catch(e){}})();`;

export function SplashHide() {
  return <script dangerouslySetInnerHTML={{ __html: HIDE }} suppressHydrationWarning />;
}

export const SPLASH_HIDE_SCRIPT = HIDE;
