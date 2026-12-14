/**
 * ============================================================================
 * Haptics on/off — the single source of truth
 * ----------------------------------------------------------------------------
 * This lives in its own leaf module ON PURPOSE. Two layers need to read the
 * preference and they already point at each other:
 *
 *     lib/native-haptics.ts  ──imports triggerHaptic──▶  lib/utils/capacitor.ts
 *
 * Putting the preference in either one and importing it from the other closes
 * a cycle. This module imports nothing, so both can depend on it safely.
 *
 * WHY THE GATE MOVED DOWN. The preference used to be private to
 * lib/fairway/haptics.ts, which meant it only governed the 13 call sites using
 * `fwHaptic`. The other 164 sites call `triggerHaptic` from capacitor.ts
 * directly and bypassed it entirely — so a user who switched haptics off would
 * still have felt roughly 93% of them. A switch that silences 13 of 177 things
 * is not an off switch. The gate now sits at the bottom layer that every path
 * funnels through.
 * ========================================================================== */

const PREF_KEY = 'helm-haptics-enabled';

/** Cached so a drag handler firing 60x/sec doesn't hit localStorage each time. */
let prefCache: boolean | null = null;

/**
 * Default ON. iOS already honours the system-wide haptics switch, so this is a
 * narrower per-app opt-out layered on top of it — defaulting off would silence
 * the app for people who never asked for that.
 */
export function areHapticsEnabled(): boolean {
  if (prefCache !== null) return prefCache;
  if (typeof window === 'undefined') return true;
  try {
    prefCache = window.localStorage.getItem(PREF_KEY) !== 'false';
  } catch {
    // Private browsing / storage disabled — fail to the default rather than
    // throwing inside a tap handler.
    prefCache = true;
  }
  return prefCache;
}

export function setHapticsEnabled(enabled: boolean): void {
  prefCache = enabled;
  if (typeof window === 'undefined') return;
  // Heard by src/clubhouse/lib/haptics.ts (HAPTICS_SWITCH_EVENT in lib/haptic-prepare.ts), which tells the native app for
  // the haptics it plays on its own (the launch's wheel ticks). An event, so this module still imports nothing.
  try {
    window.dispatchEvent(new CustomEvent('helm:haptics-switch', { detail: enabled }));
  } catch {
    // No CustomEvent (a very old engine): the launch hand-off still carries the switch.
  }
  try {
    window.localStorage.setItem(PREF_KEY, String(enabled));
  } catch {
    // Storage unavailable — the in-memory cache still applies for this session,
    // so the toggle works now even if it won't survive a reload.
  }
}

/** TEST-ONLY. Module-scoped cache outlives a single test otherwise. */
export function __resetHapticsPrefCache(): void {
  prefCache = null;
}

/* ============================================================================
 * Signature haptics — ON by default (owner shipped them, 2026-12-14)
 * ----------------------------------------------------------------------------
 * The two Core Haptics signatures (`holed`, `posted`; ios/App/App/HelmHapticsPlugin.swift) play on every device whose
 * binary has haptics v2 (src/clubhouse/lib/haptics.ts). A device turns them off in Settings › This device › "Signature
 * haptics" (shown with the motion lab, src/clubhouse/screens/settings/motion-lab.ts), stored as '0'; off, those moments
 * play the stock `success`. The master Haptics switch above still silences everything.
 * ========================================================================== */

export const SIGNATURE_HAPTICS_KEY = 'ch-haptics-signatures';

let signatureCache: boolean | null = null;

export function areSignatureHapticsEnabled(): boolean {
  if (signatureCache !== null) return signatureCache;
  if (typeof window === 'undefined') return true;
  try {
    signatureCache = window.localStorage.getItem(SIGNATURE_HAPTICS_KEY) !== '0';
  } catch {
    signatureCache = true;
  }
  return signatureCache;
}

export function setSignatureHapticsEnabled(enabled: boolean): void {
  signatureCache = enabled;
  if (typeof window === 'undefined') return;
  try {
    if (enabled) window.localStorage.removeItem(SIGNATURE_HAPTICS_KEY);
    else window.localStorage.setItem(SIGNATURE_HAPTICS_KEY, '0');
  } catch {
    // Storage unavailable: the in-memory value holds for this session.
  }
}

/** TEST-ONLY. */
export function __resetSignatureHapticsCache(): void {
  signatureCache = null;
}
