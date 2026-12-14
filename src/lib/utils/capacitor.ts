import { Capacitor, registerPlugin } from '@capacitor/core';
import type { HelmLaunchBridge } from '@/lib/native/helm-launch';
import { areHapticsEnabled } from './haptics-pref';
import { KEYBOARD_DONE_BAR_ATTR } from './keyboard-done-bar';
// NOTE: `@capacitor/keyboard` is intentionally NOT statically imported.
// Importing it on web triggers Capacitor's plugin-proxy registration and
// surfaces "Keyboard plugin is not implemented on web" as an unhandled
// rejection on every page load (400+ telemetry incidents). We dynamic-
// import inside `initCapacitor` below so the module only loads on native.
import { Browser } from '@capacitor/browser';
import { Haptics, ImpactStyle, NotificationType as HapticNotificationType } from '@capacitor/haptics';
import { StatusBar, Style as StatusBarStyle } from '@capacitor/status-bar';
import { SplashScreen } from '@capacitor/splash-screen';

/** The app's launch overlay (ios/App/App/CapacitorView.swift); only builds that ship it answer. Registered on first use. */
let helmLaunch: HelmLaunchBridge | null = null;
const launchOverlay = () => (helmLaunch ??= registerPlugin<HelmLaunchBridge>('HelmLaunch'));

/**
 * Detect if the app is running inside a Capacitor native shell (iOS/Android).
 * `window.Capacitor` exists on web too (it's the web-proxy entry point), so
 * `isNativePlatform()` is the only reliable way to tell native from browser.
 */
export function isNativeApp(): boolean {
  if (typeof window === 'undefined') return false;
  return Capacitor.isNativePlatform();
}

/**
 * Does this element want the accessory bar (with its Done key)? iOS's
 * number/decimal pad does: those pads have no return or Done key, so with the
 * accessory bar hidden the only way to put the keyboard away is tapping
 * elsewhere — and in round entry the pad covers the sticky "Next shot" bar
 * (round-entry audit, P1: ~50 extra taps a round). So does an editable
 * textarea that opts in (`KEYBOARD_DONE_BAR_ATTR`): its Return adds a line,
 * so its keyboard has no key that puts it away either.
 */
export function wantsKeyboardAccessoryBar(el: Element | null | undefined): boolean {
  if (!el) return false;
  if (el.tagName === 'TEXTAREA') {
    const area = el as HTMLTextAreaElement;
    return area.hasAttribute(KEYBOARD_DONE_BAR_ATTR) && !area.readOnly && !area.disabled;
  }
  if (el.tagName !== 'INPUT') return false;
  const input = el as HTMLInputElement;
  if (input.readOnly || input.disabled) return false;
  const mode = (input.getAttribute('inputmode') || '').toLowerCase();
  if (mode === 'numeric' || mode === 'decimal' || mode === 'tel') return true;
  const type = (input.getAttribute('type') || '').toLowerCase();
  return type === 'number' || type === 'tel';
}

type AccessoryBarKeyboard = {
  setAccessoryBarVisible: (opts: { isVisible: boolean }) => Promise<void>;
};

/** Surfaces holding the accessory bar up (`pinKeyboardAccessoryBar`). */
let accessoryPins = 0;
/** The installed bar's "show what the focused field wants" (null until `initCapacitor` has loaded the plugin). */
let accessoryRecheck: (() => void) | null = null;

/**
 * Keep the accessory bar (with its Done key) hidden everywhere EXCEPT while a
 * numeric/decimal input or an opted-in notes box has focus, or while a surface pins it
 * (`pinKeyboardAccessoryBar`). Text inputs keep the clean bar-less keyboard;
 * number pads get Done back. Focus moving between two numeric fields keeps the
 * bar up instead of flickering it off and on.
 * Returns a cleanup that removes the listeners.
 */
export function installNumericAccessoryBar(keyboard: AccessoryBarKeyboard, doc: Document = document): () => void {
  let visible = false;
  const apply = (wanted: boolean) => {
    const next = wanted || accessoryPins > 0;
    if (next === visible) return;
    visible = next;
    keyboard.setAccessoryBarVisible({ isVisible: next }).catch(() => {
      // Plugin call failed; the keyboard is still usable, just without Done.
    });
  };
  const onFocusIn = (e: FocusEvent) => apply(wantsKeyboardAccessoryBar(e.target as Element | null));
  const onFocusOut = (e: FocusEvent) => apply(wantsKeyboardAccessoryBar(e.relatedTarget as Element | null));
  const recheck = () => apply(wantsKeyboardAccessoryBar(doc.activeElement));
  doc.addEventListener('focusin', onFocusIn);
  doc.addEventListener('focusout', onFocusOut);
  accessoryRecheck = recheck;
  // A surface that pinned the bar before the plugin loaded (a cold open straight into round entry) gets it now.
  recheck();
  return () => {
    doc.removeEventListener('focusin', onFocusIn);
    doc.removeEventListener('focusout', onFocusOut);
    if (accessoryRecheck === recheck) accessoryRecheck = null;
  };
}

/**
 * Hold the accessory bar (with its Done key) up for every field while a surface
 * is mounted: round entry, where a number pad must always be able to close.
 * Pinned on mount, long before a field is focused, so the bar never races the
 * keyboard (the focus-time toggle above sends its plugin call while iOS is
 * already raising the keyboard, and has not been checked on a device). Text
 * fields get the bar too while pinned, as in Mobile Safari. Returns the
 * release; the last release puts the bar back to what the focused field wants,
 * a microtask later so a surface handing over to the next (one unmounts as the
 * other mounts) does not flicker it. Does nothing until the native plugin is
 * installed, and so nothing on the web, where Safari draws its own bar.
 */
export function pinKeyboardAccessoryBar(): () => void {
  accessoryPins += 1;
  accessoryRecheck?.();
  let released = false;
  return () => {
    if (released) return;
    released = true;
    accessoryPins -= 1;
    queueMicrotask(() => accessoryRecheck?.());
  };
}

let accessoryBarInstalled = false;

/**
 * Initialize Capacitor-specific settings (call once on app mount).
 * Hides the iOS keyboard accessory bar (prev/next/done toolbar) for text
 * input, and shows it while a number/decimal pad is up so it has a Done key.
 */
export async function initCapacitor(): Promise<void> {
  if (!isNativeApp()) return;
  try {
    const { Keyboard } = await import('@capacitor/keyboard');
    // A surface may already have pinned the bar (a cold open into round entry); the install below shows it then.
    if (accessoryPins === 0) await Keyboard.setAccessoryBarVisible({ isVisible: false });
    if (!accessoryBarInstalled && typeof document !== 'undefined') {
      accessoryBarInstalled = true;
      installNumericAccessoryBar(Keyboard);
    }
  } catch {
    // Keyboard plugin not available on this platform
  }
}

/**
 * Open this app's page in the phone's Settings app (iOS: notifications, and the rest of what the app may do), for
 * a permission the person turned down, which only Settings can turn back on. `app-settings:` is
 * UIApplication.openSettingsURLString: the app's WebView hands a top-level navigation to a URL that is not the app's
 * to iOS (Capacitor's WebViewDelegationHandler), so this needs no plugin. The iOS app only; returns false elsewhere.
 */
export function openNativeAppSettings(): boolean {
  if (!canOpenNativeAppSettings()) return false;
  window.location.href = 'app-settings:';
  return true;
}

/** Whether `openNativeAppSettings` can open anything here: the iOS app. */
export function canOpenNativeAppSettings(): boolean {
  return isNativeApp() && Capacitor.getPlatform() === 'ios';
}

/**
 * The native app's version and build number (Info.plist's CFBundleShortVersionString and CFBundleVersion), or null on
 * the web or when the plugin can't answer. `@capacitor/app` is imported only here, on native, as the keyboard plugin is
 * (see the note at the top), so the web never registers its proxy.
 */
export async function getNativeAppVersion(): Promise<{ version: string; build: string } | null> {
  if (!isNativeApp()) return null;
  try {
    const { App } = await import('@capacitor/app');
    const info = await App.getInfo();
    return info.version ? { version: info.version, build: info.build } : null;
  } catch {
    return null;
  }
}

/**
 * Open a URL in the appropriate browser.
 * In native apps, opens in-app via SFSafariViewController (iOS).
 * On web, opens in a new tab.
 */
export async function openExternalUrl(url: string): Promise<void> {
  if (isNativeApp()) {
    try {
      await Browser.open({ url });
      return;
    } catch {
      // Fall through to web behavior
    }
  }
  window.open(url, '_blank');
}

/**
 * Trigger native haptic feedback.
 * Falls back silently on web.
 *
 * Honours the user's haptics preference. That check belongs HERE rather than in
 * the callers: 164 of the app's 177 haptic call sites call this function
 * directly, and only 13 go through `fwHaptic`, which had the only gate. The
 * per-app off switch therefore used to silence about 7% of the buzzing and
 * leave the rest — so the gate moved down to the function everything funnels
 * through.
 */
export async function triggerHaptic(style: 'light' | 'medium' | 'heavy' | 'success' | 'warning' | 'error' = 'light'): Promise<void> {
  if (!isNativeApp()) return;
  if (!areHapticsEnabled()) return;
  try {
    if (style === 'success' || style === 'warning' || style === 'error') {
      const typeMap: Record<string, HapticNotificationType> = {
        success: HapticNotificationType.Success,
        warning: HapticNotificationType.Warning,
        error: HapticNotificationType.Error,
      };
      await Haptics.notification({ type: typeMap[style]! });
    } else {
      const styleMap: Record<string, ImpactStyle> = {
        light: ImpactStyle.Light,
        medium: ImpactStyle.Medium,
        heavy: ImpactStyle.Heavy,
      };
      await Haptics.impact({ style: styleMap[style]! });
    }
  } catch {
    // Haptics not available
  }
}

/**
 * iOS selection feedback — the distinct, drier "tick" UIKit uses for pickers,
 * segmented controls and scrubbers. It is NOT the same generator as a Light
 * impact: impact simulates a physical collision, selection simulates a
 * detent passing under your thumb. Collapsing the two (as the first pass of
 * `fwHaptic` did) is the single most common reason a hybrid app's taps read
 * as "web in a wrapper" on device.
 *
 * The three-call shape is deliberate and mirrors UISelectionFeedbackGenerator:
 *   selectionStart()   — prepare the Taptic Engine (warms it out of idle, so
 *                        the FIRST tick isn't swallowed by ~100ms of spin-up)
 *   selectionChanged() — one detent crossed; call per value change
 *   selectionEnd()     — release the engine back to idle
 *
 * Call start/end around a continuous gesture (drag, wheel, slider). For a
 * one-shot discrete change (tab switch), `triggerSelectionHaptic` does all
 * three in order.
 */
export async function selectionStart(): Promise<void> {
  if (!isNativeApp()) return;
  try {
    await Haptics.selectionStart();
  } catch {
    // Haptics not available
  }
}

export async function selectionChanged(): Promise<void> {
  if (!isNativeApp()) return;
  try {
    await Haptics.selectionChanged();
  } catch {
    // Haptics not available
  }
}

export async function selectionEnd(): Promise<void> {
  if (!isNativeApp()) return;
  try {
    await Haptics.selectionEnd();
  } catch {
    // Haptics not available
  }
}

/** One-shot selection tick for a discrete change (tab/segment/toggle). */
export async function triggerSelectionHaptic(): Promise<void> {
  if (!isNativeApp()) return;
  try {
    await Haptics.selectionStart();
    await Haptics.selectionChanged();
    await Haptics.selectionEnd();
  } catch {
    // Haptics not available
  }
}

/**
 * Set the native status bar style.
 *
 * @param content — the colour of the status bar GLYPHS (clock, battery, signal)
 *   'dark'  → dark glyphs, for a LIGHT background (our cream light theme)
 *   'light' → light glyphs, for a DARK background (our dark theme)
 *
 * ⚠️ Capacitor's `Style` enum is named for the BACKGROUND it suits, which is
 * the exact opposite of how iOS names it (`UIStatusBarStyle.darkContent`) and
 * of how everyone reads it:
 *
 *     Style.Dark  = "Light text for dark backgrounds"   → LIGHT glyphs
 *     Style.Light = "Dark text for light backgrounds"   → DARK glyphs
 *
 * That inversion already bit us. This function previously mapped
 * `'dark' → Style.Dark`, and its only caller passed `'dark'` under the comment
 * "dark content (dark text on light background)" — so the app shipped LIGHT
 * glyphs onto the cream background, washing the clock and battery out, and
 * silently overrode the correct `StatusBar.style: 'LIGHT'` from
 * capacitor.config.ts a moment after launch.
 *
 * This parameter now names the glyph colour, matching the iOS mental model.
 * Keep it that way — describe what you want to SEE, not the enum.
 */
async function setStatusBarStyle(content: 'light' | 'dark' = 'dark'): Promise<void> {
  if (!isNativeApp()) return;
  try {
    await StatusBar.setStyle({
      style: content === 'light' ? StatusBarStyle.Dark : StatusBarStyle.Light,
    });
  } catch {
    // StatusBar not available
  }
}

/**
 * Point the status bar at the currently active theme.
 *
 * 2.0 shipped a full light/dark/system theme, but the status bar was set once
 * at mount and never revisited — so switching to dark mode left dark glyphs on
 * a near-black surface. Reads the same `.dark` class on <html> that
 * `useGolfTheme` toggles, so `system` changes and cross-tab syncs are picked up
 * for free.
 */
export async function syncStatusBarToTheme(): Promise<void> {
  if (!isNativeApp() || typeof document === 'undefined') return;
  await setStatusBarStyle(statusBarGlyphs(document.documentElement));
}

/**
 * The glyph colour the status bar needs. A surface that paints its own bar under the status area names it on <html>
 * (`data-status-bar`): Clubhouse's phone top bar is the frame's green in both themes, so it asks for light glyphs, which
 * the theme alone would have made black on green in the light theme (CHROME-P-01). Otherwise the theme decides.
 */
export function statusBarGlyphs(html: HTMLElement): 'light' | 'dark' {
  const named = html.dataset.statusBar;
  if (named === 'light' || named === 'dark') return named;
  return html.classList.contains('dark') ? 'light' : 'dark';
}

/**
 * Hide the native splash screen with a smooth fade.
 * Using fadeOutDuration avoids the abrupt cut from splash → login screen
 * that feels jarring on iOS.
 */
export async function hideSplashScreen(): Promise<void> {
  if (!isNativeApp()) return;
  // The app's launch overlay (src/lib/native/helm-launch.ts): a page without SplashHide (or whose inline script did not
  // run) still tells it the page has painted, with no mark, so it fades. SplashHide's own hand-off goes first.
  if (Capacitor.isPluginAvailable('HelmLaunch')) {
    const w = window as unknown as { __helmLaunch?: string };
    if (w.__helmLaunch) return;
    w.__helmLaunch = 'pending';
    try {
      await launchOverlay().handoff({ mark: false, haptics: areHapticsEnabled() });
    } catch {
      // The overlay's own 8s ceiling takes it away.
    }
    w.__helmLaunch = 'done';
    return;
  }
  // The launch's ivory screen holds two seconds (owner, 2026-12-13); the page's clock starts after the tap, so waiting
  // until it reads 2000ms never cuts the hold short. Mirrors SPLASH_MIN_MS (src/clubhouse/shell/SplashHide.tsx).
  const wait = 2000 - (typeof performance !== 'undefined' ? performance.now() : 0);
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
  try {
    await SplashScreen.hide({ fadeOutDuration: 250 });
  } catch {
    // SplashScreen not available
  }
}

