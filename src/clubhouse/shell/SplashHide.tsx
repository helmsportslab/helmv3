/**
 * The iPhone app's launch splash comes down as soon as the server's page has painted (A15), not once the app's script has
 * loaded and React has hydrated (CapacitorProvider's hideSplashScreen, which stays as the fallback). The native bridge
 * is in the page from its first byte, so this inline script reaches the SplashScreen plugin through it, two frames after
 * it runs: the first frame with the page on it. In a browser there is no bridge and it does nothing. It is mounted where
 * a screen first paints: the dashboard shell, the /golf loading skeleton, and AuthFrame (sign in, every gate, welcome).
 *
 * Owner, 2026-12-13: "an ivory screen with the ship wheel logo that lasts 2 seconds then the sign in screen". The hide
 * is at the later of SPLASH_MIN_MS from launch (the page's clock starts after the tap) and the page's own first paint,
 * so the ivory never goes early and a slow page never shows a plain canvas. The native launchShowDuration (8s,
 * capacitor.config.ts) is only the ceiling.
 *
 * A copy inside the /golf loading skeleton does nothing while SkyScript's front-door cover hides that skeleton
 * (`html[data-ch-au-boot]`, a hard load of sign in): nothing it paints is seen, so sign in's own copy hides it.
 */
export const SPLASH_MIN_MS = 2000;

const HIDE = `(function(){try{var c=window.Capacitor;if(!c||!c.isNativePlatform||!c.isNativePlatform()||!c.nativePromise)return;var me=document.currentScript;if(me&&me.closest&&me.closest('[data-ch-boot-skeleton]')&&document.documentElement.hasAttribute('data-ch-au-boot'))return;var w=Math.max(0,${SPLASH_MIN_MS}-((window.performance&&performance.now())||0));setTimeout(function(){requestAnimationFrame(function(){requestAnimationFrame(function(){c.nativePromise('SplashScreen','hide',{fadeOutDuration:250}).catch(function(){});});});},w);}catch(e){}})();`;

export function SplashHide() {
  return <script dangerouslySetInnerHTML={{ __html: HIDE }} suppressHydrationWarning />;
}

export const SPLASH_HIDE_SCRIPT = HIDE;
