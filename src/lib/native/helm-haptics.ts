/**
 * Haptics v2: the page's side of the native haptics owner (ios/App/App/HelmHapticsPlugin.swift, haptics plan 13 Dec 2026).
 *
 * The native shell installs a `helmHaptic` WKScriptMessageHandler. The page posts one small object per moment and does
 * not wait for an answer: no Capacitor promise round trip, no shared plugin queue. Native plays it on a kept, prepared
 * UIFeedbackGenerator (or the app's one Core Haptics engine for a signature) on the main thread.
 *
 *   { k: kind }                 play a kind now (`CH_HAPTICS` in src/clubhouse/lib/haptics.ts)
 *   { p: kind }                 a finger is down on something that will play it: wake its generator
 *   { s: 'start'|'step'|'end' } a scrub's detents on the kept selection generator
 *   { on: boolean }             the in-app haptics switch, for the haptics native starts itself (the launch ticks)
 *
 * `hapticsV2` is the handler's presence, read synchronously on every call: a binary that ships the Swift has it from
 * document start; an older App Store binary does not, and the page keeps its @capacitor/haptics path unchanged (the web
 * ships separately from the binary, so both must work). It is never assumed from a build number, so it cannot point at
 * an unshipped build (capabilities.ts, RELEASE RULE).
 *
 * Only src/clubhouse/lib/haptics.ts calls this for Clubhouse (src/clubhouse/__tests__/motion-haptics.test.ts holds it);
 * the user's in-app switch and the one-haptic-per-moment rules are enforced there, before anything is posted.
 */

export type HapticsV2Message = { k: string } | { p: string } | { s: 'start' | 'step' | 'end' } | { on: boolean };

/** The handler name native registers (HelmHapticMessageHandler.name). */
export const HAPTICS_V2_HANDLER = 'helmHaptic';

interface MessageHandler {
  postMessage(body: unknown): void;
}

function handler(): MessageHandler | null {
  if (typeof window === 'undefined') return null;
  const handlers = (window as unknown as { webkit?: { messageHandlers?: Record<string, MessageHandler | undefined> } }).webkit?.messageHandlers;
  const h = handlers?.[HAPTICS_V2_HANDLER];
  return h && typeof h.postMessage === 'function' ? h : null;
}

/** True when the installed binary ships haptics v2 (the native `helmHaptic` handler). False on the web and on older builds. */
export function hasHapticsV2(): boolean {
  return handler() !== null;
}

/**
 * Posts one message to native, fire and forget. Returns false when there is no v2 handler (or it threw), so the caller
 * falls back to the @capacitor/haptics path.
 */
export function postHapticV2(message: HapticsV2Message): boolean {
  const h = handler();
  if (!h) return false;
  try {
    h.postMessage(message);
    return true;
  } catch {
    return false;
  }
}
