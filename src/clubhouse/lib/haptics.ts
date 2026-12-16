import { nativeKnowsHaptic, postHapticV2 } from '@/lib/native/helm-haptics';
import { isNativeApp, selectionChanged, selectionEnd, selectionStart, triggerHaptic, triggerSelectionHaptic } from '@/lib/utils/capacitor';
import { areHapticsEnabled, areSignatureHapticsEnabled } from '@/lib/utils/haptics-pref';
import { CH_HAPTIC_PREPARE_EVENT, HAPTICS_SWITCH_EVENT } from './haptic-prepare';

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
 *
 * Two paths to the Taptic Engine (haptics v2, second pass 2026-12-13). A binary that ships haptics v2 (the native
 * `helmHaptic` handler, src/lib/native/helm-haptics.ts) gets one fire-and-forget message per haptic, played on a kept,
 * prepared generator with the full texture (soft, rigid, intensity) and `hapticPrepare` on touch down. An older App
 * Store binary keeps @capacitor/haptics: each kind plays its `legacy` stand-in, exactly what it played before.
 *
 * One haptic per moment, without a delay on the touch: a touch-coupled kind (select, press, threshold, lift, commit,
 * snap, settle) plays at once, as the strongest asked for in the same task, and an equal or weaker one within 30 ms is
 * dropped; an outcome (success, warning, error and the signatures) waits one 30 ms window, takes over any touch kind
 * still queued, plays as the strongest, and an identical outcome repeated within 150 ms is dropped.
 *
 * Signatures (`holed`, `posted`, Core Haptics) shipped 2026-12-14: they play wherever `areSignatureHapticsEnabled` (on by
 * default; Settings › "Signature haptics" turns them off on a device) and the binary has haptics v2. Everywhere else the
 * moment plays `success`.
 */
export const CH_HAPTICS = {
  /** Selection tick: a picker, a segment, a switch, a choice, a checkbox; a scrub's detents go through hapticScrub. */
  select: { native: 'selection', legacy: 'selection', for: 'a picker, segment, switch, choice or checkbox changing' },
  /** Light impact: a primary button that commits with no outcome after it (opt in with `feel="press"`). */
  press: { native: 'light', legacy: 'light', for: 'a committing primary button with no later outcome' },
  /** Medium impact: a dragged item dropped, a shot logged on the round's shot screen. */
  commit: { native: 'medium', legacy: 'medium', for: 'a drag-drop commit or a shot logged' },
  /** Rigid 0.75: a threshold crossed mid-gesture (a pull passing its trigger, a swipe arming its action). */
  threshold: { native: 'rigid 0.75', legacy: 'light', for: 'a threshold crossed mid-gesture' },
  /** Heavy 0.6: a long press lifting a thing (a menu, a peek) and a drag picked up. */
  lift: { native: 'heavy 0.6', legacy: 'light', for: 'a long press lifting a thing or a drag picked up' },
  /** Rigid 0.5: a drag snapping to a detent, a slot or an end stop (a sheet's detent, a slider's end, a drop's slot). */
  snap: { native: 'rigid 0.5', legacy: 'light', for: 'a drag snapping to a detent, slot or end stop' },
  /** Soft 0.8: a soft, elastic landing (a sheet dragged shut). */
  settle: { native: 'soft 0.8', legacy: 'medium', for: 'a soft landing: a sheet dragged shut' },
  /** A write the user made that landed: Post, Save, Import, Publish, Send, Share, Assign, Got it. Not a copy, not a load. */
  success: { native: 'success', legacy: 'success', for: 'a write the user made that landed' },
  /** A destructive action, on its confirm (never as the question opens), and a write refused while offline. */
  warning: { native: 'warning', legacy: 'warning', for: 'a confirmed destructive action or a write refused offline' },
  /** A write the user made that was rejected or failed. Not a form's own validation, not a load or an effect. */
  error: { native: 'error', legacy: 'error', for: 'a write the user made that failed' },
  /** Signature: a hole's score saved with the ball holed (live scoring only). `success` where signatures are off or the binary predates them. */
  holed: { native: 'signature holed', legacy: 'success', for: 'a hole saved with the ball holed' },
  /** Signature: a round posted, with the drawn check. `success` where signatures are off or the binary predates them. */
  posted: { native: 'signature posted', legacy: 'success', for: 'a round posted' },
  /**
   * Signature: `holed` with one bright tap after it, for a hole finished under par (a birdie or better). The last bright
   * tap is the one thing that marks a better-than-usual moment; haptics never judge a bad one. `holed` on a binary that
   * predates it (native premium pass, 2026-12-16), `success` where signatures are off.
   */
  holedUnder: { native: 'signature holedUnder', legacy: 'success', for: 'a hole saved with the ball holed under par' },
} as const satisfies Record<string, { native: string; legacy: 'selection' | 'light' | 'medium' | 'success' | 'warning' | 'error'; for: string }>;

/** A haptic moment's kind. There is no bare impact: a light or medium tap is `press` or `commit`, chosen by the moment. */
export type ChHaptic = keyof typeof CH_HAPTICS;

/** One frame window: an outcome waits it out, and a touch kind suppresses an equal or weaker one within it. */
export const CH_HAPTIC_COALESCE_MS = 30;
/** An identical outcome (success, warning, error) asked for again within this is dropped. */
export const CH_HAPTIC_REPEAT_MS = 150;
/** A scrub ticks its detents at most 12 times a second. */
export const CH_SCRUB_TICK_MS = 83;

/** The strongest kind wins: an outcome over a commit over a press over a selection tick. */
const PRIORITY: Record<ChHaptic, number> = {
  select: 0,
  press: 1,
  threshold: 1,
  lift: 1,
  commit: 2,
  snap: 2,
  settle: 2,
  success: 3,
  holed: 3.5,
  posted: 3.5,
  holedUnder: 3.6,
  warning: 4,
  error: 5,
};
/** Async outcomes, never coupled to a touch: they keep the trailing window. Everything else plays at once. */
const OUTCOMES = new Set<ChHaptic>(['success', 'warning', 'error', 'holed', 'posted', 'holedUnder']);
const SIGNATURES = new Set<ChHaptic>(['holed', 'posted', 'holedUnder']);
/** A newer signature's stand-in on a binary that doesn't know it: the moment's base signature, never silence. */
const SIGNATURE_BASE: Partial<Record<ChHaptic, ChHaptic>> = { holedUnder: 'holed' };

let lastSelectAt = 0;
let lastScrubStepAt = 0;
let scrubbing = false;
let pending: ChHaptic | null = null;
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let lastOutcome: { kind: ChHaptic; at: number } | null = null;
let queuedTouch: ChHaptic | null = null;
let touchFlushQueued = false;
let lastTouch: { rank: number; at: number } | null = null;

function isKind(kind: string): kind is ChHaptic {
  return Object.prototype.hasOwnProperty.call(CH_HAPTICS, kind);
}

/**
 * A signature plays unless this device switched signatures off; then the moment is a `success`. A signature the
 * installed binary doesn't know plays its base (`holedUnder` → `holed`): native drops a kind it doesn't know.
 */
function resolve(kind: ChHaptic): ChHaptic {
  if (SIGNATURES.has(kind) && !areSignatureHapticsEnabled()) return 'success';
  const base = SIGNATURE_BASE[kind];
  return base && !nativeKnowsHaptic(kind) ? base : kind;
}

/** Selection ticks are repeatable, but not faster than the eye can follow. */
function selectTickDue(): boolean {
  const now = Date.now();
  if (now - lastSelectAt < 40) return false;
  lastSelectAt = now;
  return true;
}

function play(kind: ChHaptic): void {
  if (kind === 'select') {
    // A scrub plays its own detents through the selection generator; a one-shot tick on top doubles them.
    if (scrubbing || !selectTickDue()) return;
  }
  if (OUTCOMES.has(kind)) {
    const now = Date.now();
    if (lastOutcome && lastOutcome.kind === kind && now - lastOutcome.at < CH_HAPTIC_REPEAT_MS) return;
    lastOutcome = { kind, at: now };
  }
  // Haptics v2: one message, no round trip. An older binary has no handler and keeps the plugin path.
  if (postHapticV2({ k: kind })) return;
  const legacy = CH_HAPTICS[kind].legacy;
  const run = legacy === 'selection' ? triggerSelectionHaptic() : triggerHaptic(legacy);
  // A device or build without the haptics plugin: no tick, nothing to report.
  run.catch(() => {});
}

function flushOutcome(): void {
  flushTimer = null;
  const kind = pending;
  pending = null;
  if (kind) play(kind);
}

function flushTouch(): void {
  touchFlushQueued = false;
  const kind = queuedTouch;
  queuedTouch = null;
  // Taken over by an outcome asked for in the same task: that is the moment's one haptic.
  if (kind === null) return;
  lastTouch = { rank: PRIORITY[kind], at: Date.now() };
  play(kind);
}

export function haptic(kind: ChHaptic): void {
  if (!isNativeApp() || !areHapticsEnabled()) return;
  if (!isKind(kind)) return;
  const k = resolve(kind);
  if (OUTCOMES.has(k)) {
    // An outcome outranks every touch kind: one still queued in this task is dropped for it.
    queuedTouch = null;
    if (pending === null || PRIORITY[k] > PRIORITY[pending]) pending = k;
    if (flushTimer === null) flushTimer = setTimeout(flushOutcome, CH_HAPTIC_COALESCE_MS);
    return;
  }
  // An outcome is already on its way: it is this moment's haptic.
  if (pending !== null) return;
  const now = Date.now();
  if (lastTouch && now - lastTouch.at < CH_HAPTIC_COALESCE_MS && PRIORITY[k] <= lastTouch.rank) return;
  if (queuedTouch === null || PRIORITY[k] > PRIORITY[queuedTouch]) queuedTouch = k;
  // Played at the end of this task (a microtask: no frame, no timer), so kinds asked for together still play once.
  if (!touchFlushQueued) {
    touchFlushQueued = true;
    void Promise.resolve().then(flushTouch);
  }
}

/** A prepare (lib/haptic-prepare.ts): wake the generator for `kind` on haptics v2. Plays nothing; preference-gated. */
function prepare(kind: unknown): void {
  if (typeof kind !== 'string' || !isKind(kind)) return;
  if (!isNativeApp() || !areHapticsEnabled()) return;
  postHapticV2({ p: resolve(kind) });
}

/**
 * A continuous scrub (a slider's thumb, CH-1708): `start` as the finger lands warms the Taptic Engine, so the first
 * detent isn't late, `step` ticks each detent crossed (the same selection tick, at most every 83 ms: 12 a second),
 * `end` lets the engine idle again. On haptics v2 the kept selection generator plays it; on an older binary, the
 * bridge's selectionStart/Changed/End. While a scrub is on, a one-shot `haptic('select')` stays silent so the detents
 * are not doubled. Native only and preference-gated, like every haptic here.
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
  if (postHapticV2({ s: phase })) return;
  const run = phase === 'start' ? selectionStart : phase === 'step' ? selectionChanged : selectionEnd;
  // As above: a missing plugin only means no tick.
  run().catch(() => {});
}

/** The in-app haptics switch changed: tell native, for the haptics it starts itself (the launch's wheel ticks). */
function syncSwitch(enabled: unknown): void {
  if (typeof enabled !== 'boolean' || !isNativeApp()) return;
  postHapticV2({ on: enabled });
}

// Heard once per page: a prepare from any component (lib/haptic-prepare.ts), and the switch changing
// (src/lib/utils/haptics-pref.ts). An older binary has no v2 handler, so both are no-ops there.
if (typeof document !== 'undefined') {
  document.addEventListener(CH_HAPTIC_PREPARE_EVENT, (e) => prepare((e as CustomEvent<unknown>).detail));
  window.addEventListener(HAPTICS_SWITCH_EVENT, (e) => syncSwitch((e as CustomEvent<unknown>).detail));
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
  queuedTouch = null;
  touchFlushQueued = false;
  lastTouch = null;
}
