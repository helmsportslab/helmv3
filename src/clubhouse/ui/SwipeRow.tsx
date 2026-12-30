'use client';

import type { LucideIcon } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { haptic } from '../lib/haptics';
import { hapticPrepare } from '../lib/haptic-prepare';
import { CH_DUR, CH_EASE, chSpringCurve } from '../lib/motion';
import { useChReducedMotion } from '../lib/reduced-motion';
import { chSupportsLinear, releaseSpeed } from '../lib/sheet-drag';
import { SWIPE_ACTION_PX, SWIPE_CLAIM_EVENT, swipeArmed, swipeAxis, swipeLanding, swipeOffset, swipeShape, type SwipeSide } from '../lib/swipe-row';
import { claimTouch } from '../lib/touch-claim';
import { Icon } from './Icon';
import { PresenceRow } from './ListPresence';

export interface SwipeAction {
  label: string;
  icon: LucideIcon;
  /** Danger reads red; its release is silent and the write it confirms plays the warning (haptics v2). Accent is the green fill. */
  /** `warn` (amber) and `plain` (ink) are for a row that only opens: Roster's Injured and Away (ROS-2). */
  tone: 'accent' | 'danger' | 'warn' | 'plain';
  run: () => void;
  /** The control's id on a row that only opens (ROS-2); a full-swipe row's buttons keep the shared ids. */
  ctl?: string;
}

/**
 * A list row that swipes sideways to show an action on each side (C8, owner decision 14): leading (a swipe to the
 * right) and trailing (to the left). The rules are `lib/swipe-row.ts`: the row follows the finger 1:1 once the drag is
 * clearly sideways (10px), gives past the full mark, and on release lands where the throw would carry it (open on the
 * action, run it, or shut). Vertical drags stay the list's scroll (`touch-action: pan-y`), and iOS taking the pan
 * (`pointercancel`) springs the row shut.
 *
 * Every action must also be in the row's menu (long press, right-click, keyboard): a swipe is never the only way. The
 * revealed buttons are real buttons, inert while the row is shut. Reduced motion snaps instead of springing; the swipe
 * itself still works, being input. The root is the row's `PresenceRow`, so a list's arrivals and departures still run.
 */
export function SwipeRow({
  as = 'div',
  leading,
  trailing,
  className,
  onClaim,
  full = true,
  actionWidth = SWIPE_ACTION_PX,
  'data-ctl': ctl,
  children,
}: {
  /** One action, or (with `full={false}`) several side by side, the first nearest the row's edge. */
  leading?: SwipeAction | readonly SwipeAction[] | null;
  trailing?: SwipeAction | readonly SwipeAction[] | null;
  className?: string;
  /** Runs once a drag is claimed as a swipe, e.g. to cancel the row's long press (its events stop reaching it). */
  onClaim?: () => void;
  /**
   * False (ROS-2, Roster): no full-swipe commit. A side opens to all its actions and letting go never runs one, so a pick is
   * always a tap; a `threshold` marks the drag passing its actions' width. True (the default): one action a side, run
   * by a swipe past the full mark, with a `threshold` there.
   */
  full?: boolean;
  /** Each action's width in px (Roster's are 84, the full row height). */
  actionWidth?: number;
  /** The row's element: `li` for a row inside a list (`GroupList`'s `<ul>`, Rounds' unfinished rounds, NA-2). */
  as?: 'div' | 'li';
  'data-ctl'?: string;
  children: ReactNode;
}) {
  const leadingActs = toList(leading);
  const trailingActs = toList(trailing);
  // A full swipe runs one action, so it takes the side's first; several are for a row that only opens.
  const leadFirst = leadingActs[0] ?? null;
  const trailFirst = trailingActs[0] ?? null;
  const shape = swipeShape({ leading: full ? 1 : leadingActs.length, trailing: full ? 1 : trailingActs.length }, full ? SWIPE_ACTION_PX : actionWidth, full);
  const reduced = useChReducedMotion();
  const root = useRef<HTMLElement | null>(null);
  const content = useRef<HTMLDivElement | null>(null);
  /** Which side is open and resting on its action (its button can be pressed), or null when shut. */
  const [open, setOpen] = useState<SwipeSide | null>(null);
  /** Which side's actions show while the row is moving or open: the layer behind the row. */
  const [showing, setShowing] = useState<SwipeSide | null>(null);
  const drag = useRef<{ id: number; x0: number; y0: number; base: number; axis: 'x' | 'y' | null; offset: number; armed: boolean; samples: Array<[number, number]> } | null>(null);
  const offsetNow = useRef(0);
  /** The timer that drops the action layer once a shutting row has slid home. */
  const hideAfter = useRef(0);
  /** The tap a drag ends in (or one that shuts an open row) never lands on the row. */
  const swallow = useRef(false);
  const sides = { leading: leadingActs.length > 0, trailing: trailingActs.length > 0 };

  const paint = useCallback((offset: number) => {
    offsetNow.current = offset;
    const el = content.current;
    // Only the content moves (F6): the action's plate spans the row beneath it, so nothing is laid out per frame.
    if (el) el.style.translate = offset ? `${offset}px 0` : '';
  }, []);

  /** Springs the row to `to` (px), starting at `speed` (px per ms): the smooth spring, or a snap with reduced motion. */
  const settle = useCallback(
    (to: number, speed = 0) => {
      const el = content.current;
      if (!el) return;
      window.clearTimeout(hideAfter.current);
      const from = offsetNow.current;
      const distance = Math.abs(to - from);
      let ms = 0;
      if (reduced || distance < 0.5) el.style.transition = 'none';
      else if (chSupportsLinear()) {
        const toward = Math.sign(to - from) === Math.sign(speed) ? Math.abs(speed) : 0;
        const curve = chSpringCurve('smooth', { velocity: (toward * 1000) / distance, rest: 0.5 / distance });
        el.style.transition = `translate ${curve.ms}ms ${curve.linear}`;
        ms = curve.ms;
      } else {
        el.style.transition = `translate ${CH_DUR.base * 1000}ms cubic-bezier(${CH_EASE.join(', ')})`;
        ms = CH_DUR.base * 1000;
      }
      paint(to);
      if (to !== 0 || ms === 0) {
        setShowing(to > 0 ? 'leading' : to < 0 ? 'trailing' : null);
        return;
      }
      // Shutting: the action stays behind the row until the row has slid back over it, or the strip it leaves on the way
      // shows blank (SwipeRow audit, CH-C8). It goes once the spring has settled, unless a new drag took the row first.
      hideAfter.current = window.setTimeout(() => {
        if (!drag.current && offsetNow.current === 0) setShowing(null);
      }, ms + 32);
    },
    [paint, reduced],
  );
  useEffect(() => () => window.clearTimeout(hideAfter.current), []);

  const shut = useCallback(() => {
    setOpen(null);
    settle(0);
  }, [settle]);

  // An open row shuts when a press lands anywhere else, as iOS does.
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (e.target instanceof Node && root.current?.contains(e.target)) return;
      shut();
    };
    document.addEventListener('pointerdown', away, true);
    return () => document.removeEventListener('pointerdown', away, true);
  }, [open, shut]);

  const runSide = (side: SwipeSide, speed: number, picked?: SwipeAction) => {
    const action = picked ?? (side === 'leading' ? leadFirst : trailFirst);
    setOpen(null);
    settle(0, speed);
    if (!action) return;
    // Silent at release: a destructive one only opens its confirm (the question), and the confirmed write plays the
    // warning as it lands (Article XX); the other's own write gives its success.
    action.run();
  };

  return (
    <PresenceRow data-ctl={ctl ?? 'CTL-P007-149'}
      as={as}
      ref={root}
      className={'ch-swipe' + (className ? ` ${className}` : '')}
      data-ch-swipe-row=""
      data-side={showing ?? undefined}
      onPointerDown={(e) => {
        // The left edge belongs to Safari's own back swipe.
        if (e.pointerType === 'touch' && e.clientX < 24) return;
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        // A press on a revealed action is a fresh tap. The drag that opened the row may have ended with no click to
        // swallow (a touch that moved fires none), so its swallow must not eat this tap.
        if (e.target instanceof Element && e.target.closest('.ch-swipe__act')) {
          swallow.current = false;
          return;
        }
        if (!e.isPrimary) return;
        swallow.current = false;
        const el = content.current;
        // A row caught mid-spring is taken from where it is.
        const caught = el ? parseFloat(getComputedStyle(el).translate.split(' ')[0] ?? '0') : 0;
        if (el) el.style.transition = 'none';
        if (Number.isFinite(caught) && caught !== offsetNow.current) paint(caught);
        drag.current = { id: e.pointerId, x0: e.clientX, y0: e.clientY, base: offsetNow.current, axis: null, offset: offsetNow.current, armed: false, samples: [[e.timeStamp, e.clientX]] };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d || d.id !== e.pointerId || d.axis === 'y') return;
        const dx = e.clientX - d.x0;
        if (d.axis == null) {
          d.axis = swipeAxis(dx, e.clientY - d.y0);
          if (d.axis !== 'x') return;
          // A pull to refresh the page already took (the shell's, CH-1909) keeps the finger: the row stays put.
          if (document.querySelector('.ch-ptr[data-state="pull"], .ch-ptr[data-state="spin"]')) {
            d.axis = 'y';
            return;
          }
          // Claimed: the row is the finger's now, not the list's scroll or the tap underneath. A hold under the finger
          // (a peek) gives up, and a pull to refresh that hasn't started stays off (lib/touch-claim.ts).
          e.target?.dispatchEvent(new Event(SWIPE_CLAIM_EVENT, { bubbles: true }));
          if (e.pointerType === 'touch') claimTouch('lifted');
          (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
          onClaim?.();
          // The arm threshold's generator wakes as the row takes the finger, so the catch is not late.
          hapticPrepare('threshold');
          swallow.current = true;
          setOpen(null);
        }
        d.samples.push([e.timeStamp, e.clientX]);
        if (d.samples.length > 12) d.samples.shift();
        const width = root.current?.offsetWidth || 390;
        d.offset = swipeOffset(d.base + dx, width, sides, shape);
        const armed = swipeArmed(d.offset, width, shape);
        if (armed !== d.armed) {
          d.armed = armed;
          // The arm threshold is a `threshold` (rigid: a catch, not a value): a full swipe marks it each way across, a
          // row that only opens marks it once, going out, and nothing else plays on the drag.
          if (full || armed) haptic('threshold');
        }
        paint(d.offset);
        setShowing(d.offset > 0 ? 'leading' : d.offset < 0 ? 'trailing' : null);
      }}
      onPointerUp={(e) => {
        const d = drag.current;
        // Another finger lifting is not this drag's end: it goes on under the finger that holds the row (ALL-C4).
        if (!d || d.id !== e.pointerId) return;
        drag.current = null;
        if (d.axis !== 'x') {
          // A tap on an open row shuts it rather than opening what is under it.
          if (open && d.axis == null) {
            swallow.current = true;
            shut();
          }
          return;
        }
        const width = root.current?.offsetWidth || 390;
        const speed = releaseSpeed(d.samples, e.timeStamp);
        const landing = swipeLanding(d.offset, speed, width, shape);
        if (landing.kind === 'full') runSide(landing.side, speed);
        else if (landing.kind === 'open') {
          setOpen(landing.side);
          settle(landing.offset, speed);
        } else {
          setOpen(null);
          settle(0, speed);
        }
      }}
      onPointerCancel={(e) => {
        // iOS took the pan (a scroll won): the row springs shut. Only when it took the finger that holds the row.
        if (drag.current?.id !== e.pointerId) return;
        drag.current = null;
        shut();
      }}
      onClickCapture={(e) => {
        if (!swallow.current) return;
        swallow.current = false;
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      {full ? (
        <>
          {leadFirst && <SwipeButton data-ctl="CTL-P007-150" side="leading" action={leadFirst} open={open === 'leading'} onRun={() => runSide('leading', 0)} />}
          {trailFirst && <SwipeButton data-ctl="CTL-P007-151" side="trailing" action={trailFirst} open={open === 'trailing'} onRun={() => runSide('trailing', 0)} />}
        </>
      ) : (
        <>
          {leadingActs.length > 0 && <SwipeButtons side="leading" actions={leadingActs} width={actionWidth} open={open === 'leading'} onRun={(a) => runSide('leading', 0, a)} />}
          {trailingActs.length > 0 && <SwipeButtons side="trailing" actions={trailingActs} width={actionWidth} open={open === 'trailing'} onRun={(a) => runSide('trailing', 0, a)} />}
        </>
      )}
      <div ref={content} className="ch-swipe__c">
        {children}
      </div>
    </PresenceRow>
  );
}

const toList = (a: SwipeAction | readonly SwipeAction[] | null | undefined): readonly SwipeAction[] => (!a ? [] : Array.isArray(a) ? a : [a as SwipeAction]);

/**
 * A side of a row that only opens (ROS-2): its actions side by side in the order given, left to right, packed against the
 * row's edge, each `width` px and the row's full height. Each is a real button, inert while the side is shut. The plate
 * under them spans the row in the colour of the action nearest the row's middle, so a drag past the actions' width (the
 * rubber band) shows more of that action, never a blank strip, and the content's translate alone reveals them (F6).
 */
function SwipeButtons({ side, actions, width, open, onRun }: { side: SwipeSide; actions: readonly SwipeAction[]; width: number; open: boolean; onRun: (a: SwipeAction) => void }) {
  const inner = side === 'leading' ? actions[actions.length - 1] : actions[0];
  return (
    <div className={`ch-swipe__acts is-${side} is-many is-plate-${inner?.tone ?? 'accent'}`} inert={!open} aria-hidden={!open || undefined}>
      {actions.map((a) => (
        <button key={a.label} data-ctl={a.ctl} type="button" className={`ch-swipe__act is-${a.tone}`} style={{ width, minWidth: width }} onClick={() => onRun(a)}>
          <Icon icon={a.icon} size={18} />
          <span>{a.label}</span>
        </button>
      ))}
    </div>
  );
}

function SwipeButton({ side, action, open, onRun, 'data-ctl': ctl }: { side: SwipeSide; action: SwipeAction; open: boolean; onRun: () => void; 'data-ctl'?: string }) {
  return (
    <div className={`ch-swipe__acts is-${side}`} inert={!open} aria-hidden={!open || undefined}>
      <button data-ctl={ctl ?? 'CTL-P007-152'} type="button" className={`ch-swipe__act is-${action.tone}`} style={{ minWidth: SWIPE_ACTION_PX }} onClick={onRun}>
        <Icon icon={action.icon} size={18} />
        <span>{action.label}</span>
      </button>
    </div>
  );
}
