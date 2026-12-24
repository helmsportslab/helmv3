/**
 * ============================================================================
 * Native capability bridge — the §61 contract (iOS premium plan, 2.1 arc)
 * ----------------------------------------------------------------------------
 * The native shell renders the DEPLOYED web app, so old App Store binaries run
 * new web code indefinitely. Every native feature the web layer wants to call
 * must therefore be capability-detected against the INSTALLED binary — never
 * assumed from "the latest build has it".
 *
 * This module is the single source of truth for that detection:
 *
 *   const info = await getNativeAppInfo();      // null on web/SSR
 *   if (await hasNativeCapability('coreHapticsV1')) { ... }
 *
 * Capabilities are keyed to the MINIMUM CFBundleVersion (build number) that
 * ships them. That keeps the contract in one reviewable place with no extra
 * native plugin surface: the build number already crosses the bridge via
 * `@capacitor/app` (linked in CapApp-SPM since 8.x, unused until now).
 *
 * RELEASE RULE: a capability's min-build entry lands in the SAME PR as the
 * native code that ships it, and the iOS release checklist verifies this map
 * against the binary before upload. An entry pointing at an unshipped build
 * is a bug — `hasNativeCapability` will simply (and correctly) return false
 * on every installed binary until that build exists in the wild.
 *
 * `@capacitor/app` is dynamic-imported inside the getter — same reason as
 * Keyboard in `src/lib/utils/capacitor.ts`: a static import registers the web
 * plugin proxy and surfaces "not implemented on web" rejections on every
 * page load.
 * ========================================================================== */

import { Capacitor } from '@capacitor/core';
import { hasNativeGlass } from './helm-glass';
import { hasHapticsV2 } from './helm-haptics';
import { hasShellCapability } from './helm-shell';

/** Capabilities the web layer may probe. Extend the union alongside the map. */
export type NativeCapability =
  | 'coreHapticsV1'
  /**
   * Haptics v2 (haptics plan, 13 Dec 2026): the native `helmHaptic` handler (HelmHapticsPlugin.swift), prepared
   * generators with soft and rigid impacts and intensity, one fire-and-forget message per haptic, and the signatures.
   * Detected by the handler's presence (NATIVE_CAPABILITY_PROBES), not a build number, so it is true exactly on the
   * binaries that ship the Swift. Clubhouse reads it synchronously through src/lib/native/helm-haptics.ts.
   */
  | 'hapticsV2'
  /** Apple's Liquid Glass drawn inside the page (helm-glass.ts). Detected by the handler's presence, on iOS 26 and up. */
  | 'liquidGlassV1'
  | 'badgeV1'
  | 'liveActivityV1'
  | 'notificationActionsV1'
  /**
   * NA-6 (owner pick 2026-12-03): add one event to iOS Calendar with EventKitUI's New Event sheet (iOS 17+, no calendar
   * permission). The shell bridge (helm-shell.ts) announces it; until an installed build does, Clubhouse hides Add to
   * Calendar in the app (src/clubhouse/screens/calendar/add-to-calendar.ts, `offersAddToCalendar`).
   */
  | 'calendarEventV1'
  /** Native premium pass (2026-12-16): Home Screen quick actions, set by role (src/clubhouse/shell/NativeShellSync.tsx). */
  | 'quickActionsV1'
  /** The screen stays on while a round is scored; Settings › This device turns it off. */
  | 'keepAwakeV1'
  /** A calendar feed's webcal:// link opens Calendar's Subscribe prompt in the app (NA-5). */
  | 'webcalV1'
  /** App Shortcuts: Siri, Spotlight and the Action button open a screen (ios/App/App/App.swift). Native only. */
  | 'appIntentsV1'
  /** Handoff: the screen open now continues on the person's Mac or iPad. Native only. */
  | 'handoffV1';

/**
 * Minimum iOS build (CFBundleVersion) that ships each capability.
 * No entry may point at an unshipped build — see RELEASE RULE above.
 */
const NATIVE_CAPABILITY_MIN_BUILD: Partial<Record<NativeCapability, number>> = {
  // HelmHapticsPlugin (Core Haptics signatures) ships in the build-10 binary
  // — this entry landed in the same change as the Swift (§ RELEASE RULE).
  coreHapticsV1: 10,
};

/**
 * Capabilities the installed binary announces itself, read synchronously: a native message handler that exists only in
 * the builds that ship it. True exactly where the Swift is, so these need no min-build entry and cannot point at an
 * unshipped build.
 */
const NATIVE_CAPABILITY_PROBES: Partial<Record<NativeCapability, () => boolean>> = {
  hapticsV2: hasHapticsV2,
  // The shell bridge (native premium pass, 2026-12-16): announced by the installed binary at document start
  // (`window.__helmNative.caps`, GolfBridgeViewController.swift), so these too are true exactly where the Swift is.
  badgeV1: () => hasShellCapability('badgeV1'),
  calendarEventV1: () => hasShellCapability('calendarEventV1'),
  quickActionsV1: () => hasShellCapability('quickActionsV1'),
  keepAwakeV1: () => hasShellCapability('keepAwakeV1'),
  webcalV1: () => hasShellCapability('webcalV1'),
  appIntentsV1: () => hasShellCapability('appIntentsV1'),
  handoffV1: () => hasShellCapability('handoffV1'),
  liquidGlassV1: hasNativeGlass,
};

export interface NativeAppInfo {
  /** 'ios' | 'android' (never 'web' — web resolves to null instead). */
  platform: string;
  /** Marketing version, e.g. "2.0". */
  appVersion: string;
  /** CFBundleVersion / versionCode as a number, e.g. 9. NaN-safe: 0 when unparsable. */
  build: number;
}

let cachedInfo: NativeAppInfo | null | undefined;

/**
 * The installed binary's identity, or null on web/SSR (and on any bridge
 * failure — callers treat "unknown" exactly like "web": no native calls).
 * Cached for the session; the binary cannot change under a running WebView.
 */
export async function getNativeAppInfo(): Promise<NativeAppInfo | null> {
  if (cachedInfo !== undefined) return cachedInfo;
  if (typeof window === 'undefined' || !Capacitor.isNativePlatform()) {
    cachedInfo = null;
    return cachedInfo;
  }
  try {
    const { App } = await import('@capacitor/app');
    const info = await App.getInfo();
    const build = Number.parseInt(info.build, 10);
    cachedInfo = {
      platform: Capacitor.getPlatform(),
      appVersion: info.version,
      build: Number.isFinite(build) ? build : 0,
    };
  } catch {
    cachedInfo = null;
  }
  return cachedInfo;
}

/**
 * True only when running inside a native binary whose build ships `cap`.
 * Web, SSR, bridge failures, and unknown capabilities are all false — the
 * web experience is always the graceful fallback (§61).
 */
export async function hasNativeCapability(cap: NativeCapability): Promise<boolean> {
  const probe = NATIVE_CAPABILITY_PROBES[cap];
  if (probe) return probe();
  const minBuild = NATIVE_CAPABILITY_MIN_BUILD[cap];
  if (minBuild === undefined) return false;
  const info = await getNativeAppInfo();
  if (!info) return false;
  return info.build >= minBuild;
}

/** Test-only: reset the session cache. */
export function __resetNativeAppInfoCacheForTests(): void {
  cachedInfo = undefined;
}
