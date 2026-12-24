/**
 * The numbers every gesture and notice in Clubhouse shares, and the decisions a drag makes as the finger lets go, as pure
 * rules (component behaviour audit, 3 Dec 2026; constitution Article XVII). One place, so a long press, a toast's life or
 * a sheet's close can't drift between screens. Table-tested in `lib/__tests__/gesture-rules.test.ts`.
 */

/**
 * A finger held still this long opens a row's context menu (C8, owner decision 14) or a peek: one long press across
 * Clubhouse (motion audit 2026-12-03, B7, which settled the component behaviour audit's open question Q2 at 450 ms).
 * `lib/hold-in.ts` sinks the row toward it.
 */
export const CH_LONG_PRESS_MS = 450;
/**
 * The owner-set hold for a peek (CH-1830), a message's actions (MOT-HOLD-2), Send's Notify anyway (CH-7770) and the
 * calendar's hold-to-lift (OC-1): the one long press, 450 ms.
 */
export const CH_PEEK_HOLD_MS = CH_LONG_PRESS_MS;
/** A finger that moves further than this before the long press fires is scrolling or swiping, not holding. */
export const CH_LONG_PRESS_SLOP_PX = 10;

/**
 * The shortest life of a confirmation toast (TEST-METHOD 2026-12-03, read-time floor, after React Aria: "at least 5 s"; it
 * replaces the motion spec's 2.4 s of 15 Nov). Its clock waits while it is pressed, hovered, focused or the page is hidden (ui/Toast.tsx).
 */
export const CH_TOAST_MIN_MS = 5000;

/** A drag down past this share of the sheet's height closes it (Vaul; motion spec 15 Nov 3.4, S3.3). */
export const CH_SHEET_CLOSE_FRACTION = 0.25;
/** Where a sheet has no measured height yet (a test page, a sheet still laying out), past this many pixels instead. */
export const CH_SHEET_CLOSE_PX = 80;
/** A flick faster than this (px per ms) closes it too (Vaul's 0.4)… */
export const CH_SHEET_FLICK_PX_PER_MS = 0.4;
/** …once it has moved this far, so a tap's jitter never reads as a flick. */
export const CH_SHEET_FLICK_MIN_PX = 10;
/**
 * CB-2 (owner pick, 3 Dec 2026): a sheet with a medium detent (Calendar's phone event editor) rests showing this share of
 * the screen's height, as iOS's medium detent does…
 */
export const CH_SHEET_MEDIUM_SHARE = 0.5;
/** …has no medium when that would sit less than this far below its full height (it is short enough already)… */
export const CH_SHEET_MEDIUM_MIN_PX = 120;
/** …and dims the page behind it this much at medium (full at large), so the day reads as context, not as something to tap. */
export const CH_SHEET_MEDIUM_DIM = 0.4;

/** A toast swiped this far toward the edge its stack sits on, or flicked, is dismissed (CH-1614). */
export const CH_TOAST_SWIPE_PX = 40;
export const CH_TOAST_FLICK_PX_PER_MS = 0.5;
export const CH_TOAST_FLICK_MIN_PX = 10;

/** A switch's thumb travels this far between off and on, and a move shorter than the slop is still a tap (GES-12). */
export const CH_SWITCH_TRAVEL_PX = 17;
export const CH_SWITCH_SLOP_PX = 4;

/**
 * Whether a sheet let go `offset` px toward closing, of `size` px, moving at `speed` px/ms toward closing, closes: past
 * `fraction` of its height (80 px when it has none measured), or a flick past the flick speed once it has gone 10 px.
 * A drag toward the open position (a negative offset) never closes it.
 */
export function sheetDragCloses({ offset, size, speed, fraction = CH_SHEET_CLOSE_FRACTION }: { offset: number; size: number; speed: number; fraction?: number }): boolean {
  const past = size > 0 ? size * fraction : CH_SHEET_CLOSE_PX;
  return offset > past || (offset > CH_SHEET_FLICK_MIN_PX && speed > CH_SHEET_FLICK_PX_PER_MS);
}

/** Whether a toast let go `offset` px toward its edge, moving at `speed` px/ms that way, is dismissed. */
export function toastSwipeDismisses(offset: number, speed: number): boolean {
  return offset > CH_TOAST_SWIPE_PX || (offset > CH_TOAST_FLICK_MIN_PX && speed > CH_TOAST_FLICK_PX_PER_MS);
}

/**
 * A switch's thumb dragged `dx` px from where it rested (on or off): where it stands (`at`, 0 to the travel), whether the
 * finger moved far enough to be a drag rather than a tap, and the side it lands on (the one it is nearer, as UISwitch).
 */
export function switchDragLands(from: boolean, dx: number, travel = CH_SWITCH_TRAVEL_PX): { moved: boolean; at: number; on: boolean } {
  const at = Math.min(travel, Math.max(0, (from ? travel : 0) + dx));
  return { moved: Math.abs(dx) >= CH_SWITCH_SLOP_PX, at, on: at > travel / 2 };
}

/**
 * A panel that rests over a live view and drags between detents (the course view's shot list, owner 16 Dec 2026): its
 * middle detent shows this share of the view's height, as Maps' medium does…
 */
export const CH_PANEL_MEDIUM_SHARE = 0.32;
/** …and only exists when it sits at least this far from the detents either side of it. */
export const CH_PANEL_DETENT_GAP_PX = 96;

/**
 * The offsets (px down from fully raised) a panel `size` px tall can rest at, in a view `viewHeight` px tall with `peek`
 * px of it showing when folded: raised (0), the middle detent when there is room for one, and folded. Ascending.
 */
export function panelStops({ size, peek, viewHeight }: { size: number; peek: number; viewHeight: number }): number[] {
  const folded = Math.max(0, Math.round(size - peek));
  if (folded <= 0) return [0];
  const medium = Math.round(size - viewHeight * CH_PANEL_MEDIUM_SHARE);
  const fits = medium >= CH_PANEL_DETENT_GAP_PX && folded - medium >= CH_PANEL_DETENT_GAP_PX;
  return fits ? [0, medium, folded] : [0, folded];
}

/**
 * Where a panel let go `offset` px down from raised lands, among `stops` (ascending), moving at `speed` px/ms (positive
 * is down), having started the drag at `from`. A flick past the sheet's flick speed, once it has moved 10 px, goes on to
 * the next detent the way it was thrown from where it is (the last one when it is past them all); anything slower lands
 * on the nearest detent.
 */
export function panelDetentLands({ offset, stops, speed, from }: { offset: number; stops: readonly number[]; speed: number; from: number }): number {
  if (!stops.length) return 0;
  const moved = Math.abs(offset - from) > CH_SHEET_FLICK_MIN_PX;
  if (moved && speed > CH_SHEET_FLICK_PX_PER_MS) return stops.find((s) => s > offset + 0.5) ?? stops[stops.length - 1]!;
  if (moved && speed < -CH_SHEET_FLICK_PX_PER_MS) return [...stops].reverse().find((s) => s < offset - 0.5) ?? stops[0]!;
  return stops.reduce((best, s) => (Math.abs(s - offset) < Math.abs(best - offset) ? s : best), stops[0]!);
}

/** Let go past this share of the width, the swipe turns to the next tab… */
export const CH_TAB_SWIPE_COMMIT_SHARE = 0.4;

/**
 * Where a tab swipe let go `dx` px sideways (negative is toward the next tab), of a panel `width` px wide, moving at
 * `speed` px/ms (same sign convention), lands: 1 for the next tab, -1 for the one before, 0 to stay. It turns past 40% of
 * the width or on a flick past the sheet's flick speed once it has gone 10 px, and never when thrown back the other way
 * or toward a side with no tab.
 */
export function tabSwipeLands({ dx, width, speed, canPrev, canNext }: { dx: number; width: number; speed: number; canPrev: boolean; canNext: boolean }): -1 | 0 | 1 {
  const dir: -1 | 1 = dx < 0 ? 1 : -1;
  if (!dx || (dir === 1 && !canNext) || (dir === -1 && !canPrev)) return 0;
  const toward = -dir * speed;
  if (toward < -CH_SHEET_FLICK_PX_PER_MS) return 0;
  const far = Math.abs(dx) > (width > 0 ? width : 390) * CH_TAB_SWIPE_COMMIT_SHARE;
  const flick = Math.abs(dx) > CH_SHEET_FLICK_MIN_PX && toward > CH_SHEET_FLICK_PX_PER_MS;
  return far || flick ? dir : 0;
}

/**
 * Swipe to reply on a message (owner, 16 Dec 2026; iOS Messages): a bubble dragged right past this many px arms the
 * reply, with a `threshold` tick as it crosses; let go armed, the reply starts quoting it. Dragged left the same distance
 * it shows the thread's times, as it did before.
 */
export const CH_REPLY_SWIPE_PX = 60;

/**
 * Where a bubble sits for a finger `dx` px sideways from where it landed: 1:1 to the right up to the reply mark, then it
 * gives like a rubber band (`band`, lib/sheet-drag.ts's rubberBand, passed in so this file stays free of DOM code). To the
 * left it stays in its row: that drag is the whole thread's, for the times (MSG-C25), and a bubble that moved as well ran
 * ahead of the finger.
 */
export function replySwipeOffset(dx: number, band: (over: number) => number): number {
  if (dx <= 0) return 0;
  return dx <= CH_REPLY_SWIPE_PX ? dx : CH_REPLY_SWIPE_PX + band(dx - CH_REPLY_SWIPE_PX);
}

/** A reply swipe that drifts further than this up or down is the thread's scroll after all: it lets the bubble go. */
export const CH_REPLY_SWIPE_DRIFT_PX = 24;

/**
 * How a sideways drag of `dx` px (and `dy` px up or down) stands: the reply armed (right, past the mark), the times shown
 * (left), or neither, which is also what a drag that drifted past CH_REPLY_SWIPE_DRIFT_PX vertically is.
 */
export function replySwipeArmed(dx: number, dy = 0): 'reply' | 'time' | null {
  if (Math.abs(dy) > CH_REPLY_SWIPE_DRIFT_PX) return null;
  if (dx >= CH_REPLY_SWIPE_PX) return 'reply';
  if (dx <= -CH_REPLY_SWIPE_PX) return 'time';
  return null;
}

/** How far the reply icon under the bubble has faded in (0 to 1) for a drag of `dx` px: right only. */
export function replySwipeReveal(dx: number): number {
  return Math.round(Math.min(1, Math.max(0, dx / CH_REPLY_SWIPE_PX)) * 100) / 100;
}
