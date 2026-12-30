'use client';

import { useEffect, useId, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import { isNativeApp } from '@/lib/utils/capacitor';
import { areHapticsEnabled } from '@/lib/utils/haptics-pref';
import { haptic } from '../lib/haptics';
import { hapticPrepare } from '../lib/haptic-prepare';
import { CH_SWITCH_TRAVEL_PX, switchDragLands } from '../lib/gesture-rules';

/**
 * NA-8 (owner pick, 3 Dec 2026; it leans on WebKit behaviour Apple ships but does not document as an API): iOS 18
 * Safari plays the system's selection haptic when an `<input type="checkbox" switch>` changes, and every other Clubhouse
 * haptic is app only (lib/haptics.ts). So in Safari the switch takes the attribute, and its own drawn track stays
 * (controls.css gives it `appearance: none`, so the native switch never shows). Never in the app, where the Capacitor
 * tick already fires (two would be felt), and never with the person's Haptics setting off. Set after mount, not in the
 * markup: the server can't know it is Safari, and a render-time attribute would differ at hydration. Where WebKit has no
 * such haptic (older iOS, a desktop) the attribute does nothing and the switch is as before.
 */
export function wantsSafariSwitchHaptic(): boolean {
  return !isNativeApp() && areHapticsEnabled();
}

/**
 * An immediate on/off setting (takes effect without Save): the handoff's
 * recessed track with a raised thumb, green when on. A detent haptic on
 * change. `label` is always the accessible name, even when it isn't shown.
 * Held, the thumb stretches toward where it would travel (controls.css, CH-1620). The thumb can also be dragged (GES-12):
 * it follows the finger along its 17px travel, a selection haptic marks crossing the middle, and letting go decides by
 * where it stands. A drag never also counts as the tap that flips it.
 */
const TRAVEL = CH_SWITCH_TRAVEL_PX;
export function Switch({
  checked,
  onChange,
  label,
  hideLabel = false,
  disabled,
  busy,
  busyCode,
  describedBy,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  hideLabel?: boolean;
  disabled?: boolean;
  /** A save is in flight: the switch holds its new position but can't be flipped again. */
  busy?: boolean;
  /** Catalog number shown while busy (docs/clubhouse/catalog). */
  busyCode?: string;
  /** The id of the line that explains the switch, read after its name. */
  describedBy?: string;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    if (wantsSafariSwitchHaptic()) input.current?.setAttribute('switch', '');
  }, []);
  const thumb = useRef<HTMLSpanElement | null>(null);
  const drag = useRef<{ x: number; at: number; moved: boolean; on: boolean } | null>(null);
  const swallow = useRef(false);
  const locked = disabled || busy;
  const onDown = (e: ReactPointerEvent) => {
    if (locked || e.button !== 0) return;
    // The flip's selection tick wakes as the finger lands (a tap and a drag across the middle both play it).
    hapticPrepare('select');
    drag.current = { x: e.clientX, at: checked ? TRAVEL : 0, moved: false, on: checked };
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  };
  const onMove = (e: ReactPointerEvent) => {
    const d = drag.current;
    const el = thumb.current;
    if (!d || !el) return;
    // Where the thumb stands and which side it is nearer (lib/gesture-rules.ts): under the slop it is still a tap.
    const lands = switchDragLands(checked, e.clientX - d.x, TRAVEL);
    if (!d.moved && !lands.moved) return;
    d.moved = true;
    const { at, on } = lands;
    if (on !== d.on) {
      d.on = on;
      haptic('select');
    }
    d.at = at;
    el.style.transition = 'none';
    el.style.transform = `translateX(${at}px)`;
  };
  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    const el = thumb.current;
    if (!d?.moved) return;
    swallow.current = true;
    if (el) {
      el.style.transition = '';
      el.style.transform = '';
    }
    if (d.on !== checked) onChange(d.on);
  };
  return (
    <label data-ctl="CTL-P000-046"
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={() => {
        drag.current = null;
        if (thumb.current) {
          thumb.current.style.transition = '';
          thumb.current.style.transform = '';
        }
      }}
      onClickCapture={(e) => {
        if (!swallow.current) return;
        swallow.current = false;
        e.preventDefault();
        e.stopPropagation();
      }}
      className={'ch-switch' + (disabled ? ' is-disabled' : '') + (busy ? ' is-busy' : '')} htmlFor={id} data-ch-code={busy ? busyCode : undefined}>
      <input data-ctl="CTL-P000-047"
        ref={input}
        id={id}
        type="checkbox"
        role="switch"
        checked={checked}
        disabled={disabled || busy}
        aria-busy={busy || undefined}
        aria-describedby={describedBy}
        onChange={(e) => {
          haptic('select');
          onChange(e.target.checked);
        }}
      />
      <span className="ch-switch__track" aria-hidden>
        <span ref={thumb} className="ch-switch__thumb" />
      </span>
      <span className={hideLabel ? 'ch-sr-only' : 'ch-switch__l'}>{label}</span>
    </label>
  );
}
