'use client';

import { useRef, useState, useTransition, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { haptic } from '../lib/haptics';
import { hapticPrepare } from '../lib/haptic-prepare';
import { useChReducedMotion } from '../lib/reduced-motion';
import { CH_EASE_IOS_CSS } from '../lib/motion';
import { CH_THUMB, useSlidePlate } from '../lib/slide-plate';

/** How far a tab swipe has carried each control's chip, px (chSegFollow); the next move starts from there. */
const carried = new WeakMap<Element, number>();

/**
 * A tab swipe's chip (lib/tab-swipe.ts): moves the chosen option's chip `fraction` (0 to 1) of the way toward the option
 * `dir` away, under the finger, so the control says where the swipe is going. 0 puts it home, gliding there with
 * `animate` on the thumb's beat. A swipe that turns changes the value, and the thumb's move starts from where the chip
 * was carried (useSlidePlate's `offset`).
 */
export function chSegFollow(well: HTMLElement | null | undefined, dir: 1 | -1, fraction: number, animate = false): void {
  const on = well?.querySelector<HTMLElement>('.ch-seg__b.is-on');
  const pill = on?.querySelector<HTMLElement>('.ch-seg__pill');
  if (!well || !on || !pill) return;
  const options = Array.from(well.querySelectorAll<HTMLElement>('.ch-seg__b'));
  const next = options[options.indexOf(on) + dir];
  // An option on the row above or below (the switch wraps at large text) is not beside the chip: it stays home.
  const beside = next && next.offsetTop === on.offsetTop;
  const shift = beside && fraction > 0 ? Math.round(fraction * (next.offsetLeft - on.offsetLeft) * 10) / 10 : 0;
  pill.style.transition = animate && !shift ? `translate ${CH_THUMB.ms}ms ${CH_EASE_IOS_CSS}` : '';
  pill.style.translate = shift ? `${shift}px` : '';
  if (shift) carried.set(well, shift);
  else carried.delete(well);
}

export interface SegOption<V extends string> {
  value: V;
  label: ReactNode;
  /** Accessible label when `label` is an icon. */
  aria?: string;
  /** Not available right now: unlit, skipped by the arrow keys, not chosen by a press. */
  disabled?: boolean;
  /** A tone class on the option's key (`is-late`), for a page rule that tints the chosen one. */
  className?: string;
  /** A `data-*` hook on the option's button. */
  data?: Record<string, string>;
  /** The option's button id, for a tab list whose panel is labelled by its tab (`aria-labelledby`). */
  id?: string;
  /** As a press starts, before the tap ends: where the option opens another address, to fetch it ahead. */
  onPress?: () => void;
}

/**
 * The recessed well with a raised, pressed chip: the owner's "depth like the
 * toggles". The chip slides between options over the base beat (260 ms) on the iOS curve, with no overshoot, and the
 * content under it swaps at once (MOTION-AND-VISUAL 3.3, 4.2's motion line; CH-1615). A change ticks the selection haptic, by tap
 * or by the arrow keys, which move the selection like a native segmented control. Under Reduce Motion the chip fades in
 * at its new place over 180 ms (3.11); Animations off moves it at once.
 *
 * With `redraws` (a switch that swaps a whole view: a calendar's week for its day, a list's grouping), the chip moves in
 * the tap's own frame and the view renders as a transition after it, so a heavy view can't hold the chip back (motion
 * audit 2026-10-12: a Day/Week switch stalled the first frame 46 to 64ms in Safari). While that render runs the chip
 * shows the choice; once it lands it follows `value` again, so a caller that refuses the change puts it back. A caller
 * that runs its own loading for a change (Stats' window) leaves it off.
 *
 * One toggle (Nick, 15 Nov 2026, audit SYS-10 and spec S4.5): the Practice style everywhere, for a mode, a filter, a
 * sort or a form field's choice alike. A recessed linen well and a raised green chip with ivory words and a soft shadow.
 * The 11 Nov light `filter` weight is gone, and no page draws its own selected state (ui/__tests__/segmented-weight-css).
 *
 * What it says to VoiceOver follows what it does (Apple's and Material's segmented controls; WAI-ARIA APG): a choice that
 * sets a value (a sort, a filter, a form field) is a radio group; one that swaps a panel under it (Week | Day | List) is a
 * tab list when the caller names that panel with `panel`, each tab selected and pointing at it, with Home and End as well
 * as the arrows. Either way it is one Tab stop (audit 2026-12-03, S1-S3).
 */
export function Segmented<V extends string>({
  label,
  value,
  options,
  onChange,
  size = 'md',
  redraws = false,
  block = false,
  on = 'page',
  hook,
  panel,
}: {
  /**
   * The id of the panel each option shows, when the switch swaps a view rather than setting a value: it is then a tab list
   * (role="tab", aria-selected, aria-controls). The caller gives the shown panel that id and role="tabpanel".
   */
  panel?: (value: V) => string;
  label: string;
  /** Nothing chosen yet (a form field with no answer): no thumb, and the first available option takes the Tab stop. */
  value: V | null;
  options: ReadonlyArray<SegOption<V>>;
  onChange: (v: V) => void;
  size?: 'sm' | 'md' | 'lg';
  /** The change swaps a whole view: it renders after the chip has moved (see above). */
  redraws?: boolean;
  /** Fill the row: the options share its width equally, as a form field's choice does. */
  block?: boolean;
  /**
   * What the switch sits on. `green`: a page's green head or a feature card, where the pale track would shout. The track goes
   * quiet, the words take the on-green ink and the chosen option keeps the action green, ringed so it stands off the track.
   * 36 tall on a desk and 32 on the phone (still 44 to the finger), whatever `size` says.
   */
  on?: 'page' | 'green';
  /** A capture hook on each option (`data-ch`, with `data-v`); absent, none is drawn. */
  hook?: string;
  /** Retiring: every chip is the 260 ms iOS-curve thumb now (MOTION-AND-VISUAL 3.3), so this changes nothing. Kept for its callers. */
  plate?: 'thumb';
}) {
  const reduced = useChReducedMotion();
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const well = useRef<HTMLDivElement>(null);
  const [changing, startChange] = useTransition();
  const [chosen, setChosen] = useState<V | null>(null);
  const shown = changing && chosen !== null ? chosen : value;
  // The thumb: 260 ms on the iOS curve, a translate with the width between the options shown by a rounded clip (MOTION-AND-VISUAL
  // 3.3, 4.2; MAC-17's width change, with no layout property animated: F-29, lib/slide-plate.ts). The
  // content under it swaps at once.
  useSlidePlate(well, '.is-on > .ch-seg__pill', shown, {
    reduced,
    ink: '.ch-seg__b',
    tween: 'thumb',
    offset: () => {
      const el = well.current;
      const px = el ? (carried.get(el) ?? 0) : 0;
      if (el) carried.delete(el);
      return px;
    },
  });
  const pick = (v: V) => {
    if (v === shown) return;
    haptic('select');
    if (!redraws) return onChange(v);
    setChosen(v);
    startChange(() => onChange(v));
  };
  // GES-12: the chosen plate can be dragged. A finger that lands on it and slides picks each option it passes, with the
  // selection haptic per stop (pick), as iOS's segmented control does; the plate glides on the same thumb tween.
  const dragging = useRef<number | null>(null);
  // The option at the finger. The row comes first, since options wrap at large text: the row nearest the finger, so one that
  // drifts above or below the control still picks, as iOS's does. On one row only the place across counts.
  const optionAt = (x: number, y: number): number => {
    const boxes = refs.current.map((b) => b?.getBoundingClientRect() ?? null);
    const off = (r: DOMRect) => Math.max(r.top - y, y - r.bottom, 0);
    const nearest = Math.min(...boxes.flatMap((r) => (r ? [off(r)] : [])));
    return boxes.findIndex((r, i) => !!r && !refs.current[i]?.disabled && off(r) <= nearest + 1 && x >= r.left && x < r.right);
  };
  const onDragStart = (e: PointerEvent) => {
    // A tap or a drag on the well picks with the selection tick: it wakes as the finger lands.
    if (e.button === 0) hapticPrepare('select');
    const b = (e.target as Element).closest?.('.ch-seg__b');
    if (!b || !b.classList.contains('is-on') || e.button !== 0) return;
    dragging.current = e.pointerId;
    well.current?.setPointerCapture?.(e.pointerId);
  };
  const onDragMove = (e: PointerEvent) => {
    if (dragging.current !== e.pointerId) return;
    const n = optionAt(e.clientX, e.clientY);
    const o = n >= 0 ? options[n] : undefined;
    if (o && !o.disabled) pick(o.value);
  };
  const onDragEnd = (e: PointerEvent) => {
    if (dragging.current === e.pointerId) dragging.current = null;
  };
  const tabs = !!panel;
  // One Tab stop: the chosen option, or with none chosen the first that is available (APG radio group).
  const stop = options.some((o) => o.value === shown) ? shown : options.find((o) => !o.disabled)?.value;
  const onKey = (e: KeyboardEvent, i: number) => {
    // As tabs, Home and End go to the first and last available option (APG tabs); a radio group keeps to the arrows.
    const edge = tabs && (e.key === 'Home' || e.key === 'End');
    const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' || (edge && e.key === 'Home') ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' || (edge && e.key === 'End') ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    // The next option that is available: an unavailable one is stepped over, not stopped on. Home starts from before
    // the first, End from after the last.
    let n = !edge ? i : e.key === 'Home' ? -1 : options.length;
    for (let step = 0; step < options.length; step++) {
      n = (((n + d) % options.length) + options.length) % options.length;
      if (!options[n]?.disabled) break;
    }
    const next = options[n];
    if (!next || next.disabled) return;
    pick(next.value);
    refs.current[n]?.focus();
  };
  return (
    <div data-ctl="CTL-P000-039" ref={well} className={`ch-seg ch-well ch-seg--${on === 'green' ? 'md' : size}${block ? ' ch-seg--block' : ''}${on === 'green' ? ' ch-seg--green' : ''}`} role={tabs ? 'tablist' : 'radiogroup'} aria-label={label} onPointerDown={onDragStart} onPointerMove={onDragMove} onPointerUp={onDragEnd} onPointerCancel={onDragEnd}>
      {options.map((o, i) => {
        const isOn = o.value === shown;
        return (
          <button data-ctl="CTL-P000-040"
            key={o.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            id={o.id}
            role={tabs ? 'tab' : 'radio'}
            aria-checked={tabs ? undefined : isOn}
            aria-selected={tabs ? isOn : undefined}
            aria-controls={panel?.(o.value)}
            aria-label={o.aria}
            tabIndex={o.value === stop ? 0 : -1}
            disabled={o.disabled}
            className={'ch-seg__b' + (isOn ? ' is-on' : '') + (o.className ? ` ${o.className}` : '')}
            {...o.data}
            data-ch={hook}
            data-v={hook ? o.value : undefined}
            onPointerDown={o.onPress}
            onClick={() => pick(o.value)}
            onKeyDown={(e) => onKey(e, i)}
          >
            {isOn && <span className="ch-seg__pill" aria-hidden="true" />}
            <span className="ch-seg__l">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Pill toggles in a row (for example Active · 7 / Inactive · 1 / All). Single choice. */
export function PillGroup<V extends string>({
  label,
  value,
  options,
  onChange,
  solid = false,
}: {
  label: string;
  value: V;
  options: ReadonlyArray<SegOption<V>>;
  onChange: (v: V) => void;
  /** The picked pill is a solid plate (`.ch-pill--solid`) instead of the pale one: for a short row whose one choice must read at a glance. */
  solid?: boolean;
}) {
  return (
    <div className="ch-pills" role="group" aria-label={label}>
      {options.map((o) => (
        <button data-ctl="CTL-P000-041"
          key={o.value}
          type="button"
          className={solid ? 'ch-pill ch-pill--solid ch-num' : 'ch-pill ch-num'}
          aria-pressed={o.value === value}
          aria-label={o.aria}
          onClick={() => {
            if (o.value !== value) haptic('select');
            onChange(o.value);
          }}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
