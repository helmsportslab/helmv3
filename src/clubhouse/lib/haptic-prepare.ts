import type { ChHaptic } from './haptics';

/**
 * Prepare a haptic: a finger is down on something that will play `kind` (a key with a feel, a switch, a segment, a
 * swipe claiming its axis, a long press starting, a pull starting, a sheet drag starting), so its generator wakes now
 * and the haptic is not ~50 ms late when it fires (AX Part 6 "Button Tap": prepare in touchesBegan, fire in touchesEnded;
 * AHE "call prepare() during touchesBegan or gesture start"). For a signature it warms the Core Haptics engine.
 *
 * This plays nothing and reaches no bridge: it only says so, as a DOM event, and `lib/haptics.ts` (the one file that
 * reaches the native bridge) hears it, checks the user's switch and passes it to native on haptics v2. It is its own
 * module so a call from a component never depends on how a test stands in for `lib/haptics.ts`.
 */
export const CH_HAPTIC_PREPARE_EVENT = 'ch:haptic-prepare';

/** The in-app haptics switch changed (`setHapticsEnabled`, src/lib/utils/haptics-pref.ts, dispatches it on window). */
export const HAPTICS_SWITCH_EVENT = 'helm:haptics-switch';

export function hapticPrepare(kind: ChHaptic): void {
  if (typeof document === 'undefined') return;
  document.dispatchEvent(new CustomEvent<ChHaptic>(CH_HAPTIC_PREPARE_EVENT, { detail: kind }));
}

/**
 * A choice's `onPointerDown` (a chip, a radio, a station): the selection tick it may play on release wakes as the finger
 * lands, as `ui/Segmented` and `ui/Switch` do. Primary button only; plays nothing.
 */
export function prepareSelect(e: { button: number }): void {
  if (e.button === 0) hapticPrepare('select');
}
