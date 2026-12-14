/**
 * The app's launch hand-off, the page's side (owner, 2026-12-13: launch motion "Turn and hand-off").
 *
 * On a cold launch the iPhone app lays a native overlay over the web view (ios/App/App/CapacitorView.swift,
 * HelmLaunchOverlay): the launch screen's ivory, hills and Helm mark, the wheel turning. The page tells it when it has
 * painted, and where its own mark is, through the app-local `HelmLaunch` plugin:
 *
 *   prepare({ rect })          the sign-in lockup's mark, in CSS px (points); the overlay places its copy of it there
 *   handoff({ mark, haptics }) the page has painted; resolves when the page should show its mark: at the end of the
 *                              glide ('glide'), as the fade starts ('fade'), or when the overlay gave up ('fallback')
 *   finish()                   the page shows its mark; the overlay goes
 *
 * The page keeps its mark hidden (`html[data-ch-launch-mark]`) from then until the overlay says so, so the
 * screen never has two marks or none. Binaries without the plugin (every build before this one: old App Store
 * binaries run the deployed web code) keep the SplashScreen plugin's splash, which the page hides as before.
 *
 * `launchHandoff` runs as an inline script (SplashHide serialises it with `toString()`), before the app's JavaScript
 * has loaded, so it is self-contained: no imports, no closures over module scope, ES2017 only.
 */

/** Seconds' worth of launch the page never cuts short: the launch picture holds at least this long. */
export const LAUNCH_MIN_MS = 2000;
/** The page never keeps its mark hidden longer than this, whatever the overlay does. */
export const LAUNCH_CEILING_MS = 8000;
/** On <html> while the overlay holds its copy of the page's mark (src/clubhouse/styles/auth.css hides the mark). */
export const LAUNCH_MARK_ATTR = 'data-ch-launch-mark';
/** The page's mark the overlay glides into: the sign-in lockup's Helm mark. */
export const LAUNCH_MARK_SELECTOR = '.ch-au-lockup__mark .ch-helm-mark';

export interface LaunchRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type LaunchMode = 'glide' | 'fade' | 'fallback' | 'none';

/** The HelmLaunch plugin's methods (CapacitorView.swift, HelmLaunchPlugin). */
export interface HelmLaunchBridge {
  prepare(options: { rect: LaunchRect }): Promise<{ active: boolean; captured: boolean }>;
  handoff(options: { mark: boolean; haptics?: boolean }): Promise<{ active: boolean; mode: LaunchMode }>;
  finish(): Promise<void>;
}

/** What `launchHandoff` reaches for on `window`: the native bridge Capacitor injects. */
interface LaunchCapacitor {
  isNativePlatform?: () => boolean;
  nativePromise?: (plugin: string, method: string, options?: unknown) => Promise<unknown>;
  Plugins?: Record<string, unknown>;
  /** Native plugins announce themselves here on iOS (`Plugins.X` exists only once the app's JS has registered X). */
  PluginHeaders?: Array<{ name: string }>;
}

/**
 * The hand-off. Runs once per page (the first SplashHide to run claims it), in the app only.
 * `state` (on window) is 'pending' while it runs and 'done' after; CapacitorProvider's fallback reads it.
 */
export function launchHandoff(minMs: number, ceilingMs: number, markAttr: string, markSelector: string): void {
  const w = window as unknown as {
    Capacitor?: LaunchCapacitor;
    __helmLaunch?: string;
    performance?: Performance;
  };
  const d = document;
  const c = w.Capacitor;
  if (!c || !c.isNativePlatform || !c.isNativePlatform() || !c.nativePromise) return;
  const native = c.nativePromise;
  const me = d.currentScript;
  const inSkeleton = !!(me && me.closest && me.closest('[data-ch-boot-skeleton]'));
  const twoFrames = (then: () => void) => requestAnimationFrame(() => requestAnimationFrame(then));
  const headers = c.PluginHeaders || [];
  const overlay = headers.some((h) => h && h.name === 'HelmLaunch');
  // The /golf loading skeleton is not a destination: with the launch overlay its copy never speaks (the route's own
  // copy, or CapacitorProvider's after hydration, does). Without it, the skeleton's copy hides the old splash unless
  // SkyScript's front-door cover hides the skeleton (a hard load of sign in, whose own copy speaks).
  if (inSkeleton && (overlay || d.documentElement.hasAttribute('data-ch-au-boot'))) return;
  if (!overlay) {
    // A binary without the launch overlay: its SplashScreen splash comes down after the hold, on the second frame.
    const wait = Math.max(0, minMs - ((w.performance && w.performance.now()) || 0));
    setTimeout(() => twoFrames(() => {
      native('SplashScreen', 'hide', { fadeOutDuration: 250 }).catch(() => undefined);
    }), wait);
    return;
  }
  if (w.__helmLaunch) return;
  w.__helmLaunch = 'pending';
  const root = d.documentElement;
  const call = (method: string, options?: unknown) => native('HelmLaunch', method, options || {});
  let ended = false;
  const end = () => {
    if (ended) return;
    ended = true;
    clearTimeout(guard);
    root.removeAttribute(markAttr);
    w.__helmLaunch = 'done';
  };
  // Whatever happens natively, the page's mark is never hidden past the ceiling.
  const guard = setTimeout(end, ceilingMs);
  let haptics = true;
  try {
    haptics = window.localStorage.getItem('helm-haptics-enabled') !== 'false';
  } catch {
    haptics = true;
  }
  const fade = () => {
    call('handoff', { mark: false, haptics }).then(end, end);
  };
  // Measure once the document is parsed (the streamed route is in place and SkyScript's cover is gone, both at
  // DOMContentLoaded) and the fonts are in (the lockup's layout), with 1.5s at most for the fonts.
  const parsed = new Promise<void>((resolve) => {
    if (d.readyState !== 'loading') resolve();
    else d.addEventListener('DOMContentLoaded', () => resolve(), { once: true });
  });
  const settled = parsed.then(() => {
    const fonts = d.fonts && d.fonts.ready ? d.fonts.ready : Promise.resolve();
    return Promise.race([fonts, new Promise((resolve) => setTimeout(resolve, 1500))]);
  });
  // The lockup may arrive in a streamed chunk that React reveals after parsing, and may still be settling: watch it
  // frame by frame until it is on screen and has held still for two frames, for a second at most, then glide to it.
  const visible = (el: Element | null) => {
    if (!el) return null;
    const box = el.getBoundingClientRect();
    const shown = box.width > 2 && box.height > 2 && box.bottom > 0 && box.top < window.innerHeight
      && getComputedStyle(el).visibility !== 'hidden';
    return shown ? box : null;
  };
  const watch = (then: (box: DOMRect | null) => void) => {
    let first = -1;
    let last: DOMRect | null = null;
    let still = 0;
    const look = (now: number) => {
      if (first < 0) first = now;
      const box = visible(d.querySelector(markSelector));
      const same = !!box && !!last && Math.abs(box.left - last.left) < 0.5 && Math.abs(box.top - last.top) < 0.5
        && Math.abs(box.width - last.width) < 0.5;
      still = same ? still + 1 : 0;
      last = box;
      if (box && still >= 2) then(box);
      else if (now - first > 1000) then(null);
      else requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  };
  settled.then(() => watch((r) => {
    if (!r) {
      fade();
      return;
    }
    // The overlay answers within 600 ms; a second is the most the page waits before it asks for the fade instead.
    const asked = call('prepare', { rect: { x: r.left, y: r.top, width: r.width, height: r.height } });
    const late = new Promise((resolve) => setTimeout(() => resolve({ captured: false }), 1000));
    Promise.race([asked, late]).then((res) => {
      const ok = !!res && (res as { captured?: boolean }).captured === true;
      if (!ok) {
        fade();
        return;
      }
      // The overlay holds its copy: hide the page's mark (painted), then let the glide start.
      root.setAttribute(markAttr, '');
      twoFrames(() => {
        call('handoff', { mark: true, haptics }).then(() => {
          // The overlay's copy sits exactly on it: show the page's mark, let it paint, then the overlay goes.
          root.removeAttribute(markAttr);
          twoFrames(() => {
            call('finish').then(end, end);
          });
        }, end);
      });
    }, fade);
  }), fade);
}
