'use client';

/**
 * P-4 4.8: the series question on a drop. A repeating event dropped at a new time asks "This event" (focused, the
 * default) or "This and following"; dropped on another day only "This event" can be chosen, because moving the rest
 * by days would leave the series' rule naming the old weekday (6.4, BYDAY drift). Esc, Cancel or a tap outside puts the
 * card back. Anchored to the dropped block, in the shared menu material, flipping to stay on screen.
 *
 * P-5 6.4: the tournament round confirm ("Move Pinehurst Invitational R1 to Fri 6 Nov, 8:42 AM?") is RoundMoveConfirm.
 */
import { m } from 'motion/react';
import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { haptic } from '../../lib/haptics';
import { CH_POP, chTween } from '../../lib/motion';
import { useChReducedMotion } from '../../lib/reduced-motion';
import { menuKeyDown } from '../../ui/Menu';
import type { ChMoveScope } from './move-write';

const W = 248;

/** Below the event the question is about, or above it, always on screen. The phone keeps each neighbouring day's page in
 *  the document, so the first row with the event's id can be off screen: the one in view is the one that was dropped. */
function spotBy(anchorId: string, h: number): { left: number; top: number } {
  const rects = [...document.querySelectorAll<HTMLElement>(`[data-ev-id="${CSS.escape(anchorId)}"]`)].map((el) => el.getBoundingClientRect());
  const seen = rects.find((r) => r.bottom > 0 && r.top < window.innerHeight && r.right > 0 && r.left < window.innerWidth);
  const r = seen ?? rects[0] ?? { top: window.innerHeight / 2, bottom: window.innerHeight / 2, left: window.innerWidth / 2 - W / 2 };
  const top = window.innerHeight - r.bottom - 8 >= h ? r.bottom + 8 : r.top - h - 8;
  return {
    left: Math.max(8, Math.min(r.left, window.innerWidth - W - 8)),
    top: Math.max(8, Math.min(top, window.innerHeight - h - 8)),
  };
}

export function SeriesScopeMenu({ anchorId, dayChanged, onPick, onCancel }: { anchorId: string; dayChanged: boolean; onPick: (scope: Extract<ChMoveScope, 'this' | 'thisAndFuture'>) => void; onCancel: () => void }) {
  const reduced = useChReducedMotion();
  const list = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    setPos(spotBy(anchorId, list.current?.offsetHeight || 180));
    const frame = requestAnimationFrame(() => list.current?.querySelector<HTMLElement>('[role="menuitemradio"]')?.focus({ preventScroll: true }));
    const outside = (e: PointerEvent) => {
      if (!list.current?.contains(e.target as Node)) onCancel();
    };
    document.addEventListener('pointerdown', outside, true);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('pointerdown', outside, true);
    };
  }, [anchorId, onCancel]);
  const pick = (scope: 'this' | 'thisAndFuture') => {
    haptic('select');
    onPick(scope);
  };
  if (typeof document === 'undefined') return null;
  return createPortal(
    <m.div
      ref={list}
      role="menu"
      aria-label="Repeating event"
      className="ch-menu ch-popover ch-dd-scope"
      data-ui="clubhouse"
      style={{ left: pos?.left ?? -9999, top: pos?.top, width: W }}
      initial={reduced ? { opacity: 0 } : CH_POP.initial}
      animate={reduced ? { opacity: 1 } : CH_POP.animate}
      transition={chTween('quick', reduced)}
      onKeyDown={(e) => menuKeyDown(e, list.current, { onEscape: onCancel, onTab: onCancel })}
    >
      <div className="ch-dd-scope__h" aria-hidden="true">
        Repeating event
      </div>
      <button data-ctl="CTL-P006-044" type="button" role="menuitemradio" aria-checked="true" className="ch-menu__item" onClick={() => pick('this')}>
        This event
      </button>
      <button data-ctl="CTL-P006-045" type="button" role="menuitemradio" aria-checked="false" aria-disabled={dayChanged || undefined} aria-describedby={dayChanged ? 'ch-dd-scope-help' : undefined} className="ch-menu__item" onClick={() => !dayChanged && pick('thisAndFuture')}>
        This and following
      </button>
      {dayChanged && (
        <p id="ch-dd-scope-help" className="ch-dd-scope__help">
          To move the series to another day, use Edit.
        </p>
      )}
      <div className="ch-menu__sep" role="separator" />
      <button data-ctl="CTL-P006-046" type="button" role="menuitem" className="ch-menu__item ch-dd-scope__cancel" onClick={onCancel}>
        Cancel
      </button>
    </m.div>,
    document.querySelector('.ch-root') ?? document.body,
  );
}

/**
 * P-5 6.4: a tournament round dropped somewhere new asks first, in the same material as the series question: the move
 * and what happens to the players' tee times, then Cancel (Esc, a tap outside) or Move round, which is focused.
 */
export function RoundMoveConfirm({ anchorId, question, teeSheet, onMove, onCancel }: { anchorId: string; question: string; teeSheet: boolean; onMove: () => void; onCancel: () => void }) {
  const reduced = useChReducedMotion();
  const box = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    setPos(spotBy(anchorId, box.current?.offsetHeight || 160));
    const frame = requestAnimationFrame(() => box.current?.querySelector<HTMLElement>('[data-primary]')?.focus({ preventScroll: true }));
    const outside = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) onCancel();
    };
    document.addEventListener('pointerdown', outside, true);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('pointerdown', outside, true);
    };
  }, [anchorId, onCancel]);
  if (typeof document === 'undefined') return null;
  return createPortal(
    <m.div
      ref={box}
      role="dialog"
      aria-label={question}
      className="ch-menu ch-popover ch-dd-scope"
      data-ui="clubhouse"
      style={{ left: pos?.left ?? -9999, top: pos?.top, width: W }}
      initial={reduced ? { opacity: 0 } : CH_POP.initial}
      animate={reduced ? { opacity: 1 } : CH_POP.animate}
      transition={chTween('quick', reduced)}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          onCancel();
        }
      }}
    >
      <div className="ch-dd-scope__h">{question}</div>
      <p className="ch-dd-scope__help">{teeSheet ? 'Each player’s tee time moves by the same amount.' : 'Players’ tee times aren’t changed.'}</p>
      <div className="ch-menu__sep" role="separator" />
      <button data-ctl="CTL-P006-047" type="button" className="ch-menu__item ch-dd-scope__cancel" onClick={onCancel}>
        Cancel
      </button>
      <button data-ctl="CTL-P006-048"
        type="button"
        className="ch-menu__item"
        data-primary=""
        onClick={() => {
          haptic('select');
          onMove();
        }}
      >
        Move round
      </button>
    </m.div>,
    document.querySelector('.ch-root') ?? document.body,
  );
}
