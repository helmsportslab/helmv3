import { isNativeApp, selectionChanged, selectionEnd, selectionStart, triggerHaptic, triggerSelectionHaptic } from '@/lib/utils/capacitor';
import { areHapticsEnabled } from '@/lib/utils/haptics-pref';

/**
 * Clubhouse haptic grammar: the one map (D-70, codified by the motion audit 2026-12-03; `.claude/rules/clubhouse.md`;
 * UI Constitution Article XX). Every call is fire-and-forget and a no-op on the web, when the user turned haptics off,
 * or when the bridge fails.
 *
 * A call names a moment's kind from CH_HAPTICS, never a raw impact: this file is the only one that reaches the native
 * bridge (`src/clubhouse/__tests__/motion-haptics.test.ts` holds that), so a bare impact() cannot be written.
 *
 * Silent by default (haptics pass 2026-12-13): navigation, opening a sheet, menu or confirm, plain taps, typing, a
 * clipboard copy, scroll, hover and a network drop play nothing. An outcome (success, warning, error) is only for a write
 * the user made; a destructive action's `warning` fires when it is confirmed, never when the question opens; a form the
 * app refuses stays silent (its inline error and focus say it), and a write refused while offline is a `warning`.
 * One haptic per moment: `haptic()` coalesces what lands within one frame window to the strongest kind, and drops an
 * identical outcome repeated within 150 ms.
 *
 * Signature (Core Haptics) patterns are not used here: they are not approved for product flows until the owner's
 * on-device pass.
 */
export const CH_HAPTICS = {
  /** Selection tick: a picker, a segment, a switch, a choice, a checkbox; a scrub's detents go through hapticScrub. */
  select: { native: 'selection', for: 'a picker, segment, switch, choice or checkbox changing' },
  /** Light impact: a primary button that commits with no outcome after it (opt in with `feel="press"`), a threshold crossing (a pull passing its trigger, a long press), a drag pick-up. */
  press: { native: 'light', for: 'a committing primary button with no later outcome, a threshold crossing or a drag pick-up' },
  /**
   * Medium impact: a drag-drop commit (a sheet dragged shut settling at a stop, a dragged item dropped) and a shot logged
   * on the round's shot screen. The app's pull to refresh passing its trigger still rides it (CH-1709); under the map it
   * is a threshold crossing, `press`, which the shell's pull to refresh moves to.
   */
  commit: { native: 'medium', for: 'a drag-drop commit or a shot logged' },
  /** A write the user made that landed: Post, Save, Import, Publish, Send, Share, Assign, Got it. Not a copy, not a load. */
  success: { native: 'success', for: 'a write the user made that landed' },
  /** A destructive action, on its confirm (never as the question opens), and a write refused while offline. */
  warning: { native: 'warning', for: 'a confirmed destructive action or a write refused offline' },
  /** A write the user made that was rejected or failed. Not a form's own validation, not a load or an effect. */
  error: { native: 'error', for: 'a write the user made that failed' },
} as const satisfies Record<string, { native: 'selection' | 'light' | 'medium' | 'success' | 'warning' | 'error'; for: string }>;

/** A haptic moment's kind. There is no bare impact: a light or medium tap is `press` or `commit`, chosen by the moment. */
export type ChHaptic = keyof typeof CH_HAPTICS;

/** One frame window: kinds asked for within it play once, as the strongest (one haptic per moment). */
export const CH_HAPTIC_COALESCE_MS = 30;
/** An identical outcome (success, warning, error) asked for again within this is dropped. */
export const CH_HAPTIC_REPEAT_MS = 150;
/** A scrub ticks its detents at most 12 times a second. */
export const CH_SCRUB_TICK_MS = 83;

/** The strongest kind wins a frame window: an outcome over a commit over a press over a selection tick. */
const PRIORITY: Record<ChHaptic, number> = { select: 0, press: 1, commit: 2, success: 3, warning: 4, error: 5 };
const OUTCOMES = new Set<ChHaptic>(['success', 'warning', 'error']);

let lastSelectAt = 0;
let lastScrubStepAt = 0;
let scrubbing = false;
let pending: ChHaptic | null = null;
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let lastOutcome: { kind: ChHaptic; at: number } | null = null;

/** Selection ticks are repeatable, but not faster than the eye can follow. */
function selectTickDue(): boolean {
  const now = Date.now();
  if (now - lastSelectAt < 40) return false;
  lastSelectAt = now;
  return true;
}

function play(kind: ChHaptic): void {
  const native = CH_HAPTICS[kind].native;
  const run = async () => {
    if (native === 'selection') {
      // A scrub plays its own detents through the selection generator; a one-shot tick on top doubles them.
      if (scrubbing || !selectTickDue()) return;
      await triggerSelectionHaptic();
      return;
    }
    if (OUTCOMES.has(kind)) {
      const now = Date.now();
      if (lastOutcome && lastOutcome.kind === kind && now - lastOutcome.at < CH_HAPTIC_REPEAT_MS) return;
      lastOutcome = { kind, at: now };
    }
    await triggerHaptic(native);
  };
  // A device or build without the haptics plugin: no tick, nothing to report.
  run().catch(() => {});
}

function flush(): void {
  flushTimer = null;
  const kind = pending;
  pending = null;
  if (kind) play(kind);
}

export function haptic(kind: ChHaptic): void {
  if (!isNativeApp() || !areHapticsEnabled()) return;
  if (!Object.prototype.hasOwnProperty.call(CH_HAPTICS, kind)) return;
  if (pending === null || PRIORITY[kind] > PRIORITY[pending]) pending = kind;
  if (flushTimer === null) flushTimer = setTimeout(flush, CH_HAPTIC_COALESCE_MS);
}

/**
 * A continuous scrub (a slider's thumb, CH-1708): `start` as the finger lands warms the Taptic Engine, so the first
 * detent isn't late, `step` ticks each detent crossed (the same selection tick, at most every 83 ms: 12 a second),
 * `end` lets the engine idle again. UIKit's selection generator, through the bridge's selectionStart/Changed/End. While
 * a scrub is on, a one-shot `haptic('select')` stays silent so the detents are not doubled. Native only and
 * preference-gated, like every haptic here.
 */
export function hapticScrub(phase: 'start' | 'step' | 'end'): void {
  if (phase === 'start') scrubbing = true;
  else if (phase === 'end') scrubbing = false;
  if (!isNativeApp() || !areHapticsEnabled()) return;
  if (phase === 'step') {
    const now = Date.now();
    if (now - lastScrubStepAt < CH_SCRUB_TICK_MS) return;
    lastScrubStepAt = now;
  }
  const run = phase === 'start' ? selectionStart : phase === 'step' ? selectionChanged : selectionEnd;
  // As above: a missing plugin only means no tick.
  run().catch(() => {});
}

/** Tests only: forget every window and timer, so one case cannot leak into the next. */
export function __resetHapticsForTests(): void {
  if (flushTimer !== null) clearTimeout(flushTimer);
  flushTimer = null;
  pending = null;
  lastOutcome = null;
  lastSelectAt = 0;
  lastScrubStepAt = 0;
  scrubbing = false;
}
