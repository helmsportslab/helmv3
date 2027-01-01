'use client';

import { m } from 'motion/react';
import { useLayoutEffect, useRef, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import type { ChCourseHole } from '../../data/course-page-shape';
import { holeLabel } from '../../data/hole-label';
import { hapticScrub } from '../../lib/haptics';
import { CH_EASE_OUT_CSS } from '../../lib/motion';
import { useChReducedMotion } from '../../lib/reduced-motion';
import { useSlidePlate } from '../../lib/slide-plate';
import { useFadeOnChange, useOpening } from './course-motion';
import { mostToGain, tileLabel } from './HoleMap';

/**
 * The course hole by hole, in the masthead (design A, 31 Dec 2026): one bar a hole, the player's average to par there. Over
 * par hangs under the line, under par stands on it; the chosen hole is brass on a soft plate. It is a set of options: the
 * arrows step a hole, Home and End go to the ends, a tap picks, and a finger drawn sideways picks each hole it passes.
 */

/** An average this close to par is a line, not a bar. */
const LEVEL = 0.05;
/** From half a shot over par a hole stands out in cream; under that it is sand. */
const COSTS = 0.5;
/** How far a finger goes sideways before it is a scrub and not a tap or a scroll. */
const SCRUB_PX = 6;
/** The bars' own arrival (plan, section 7): each 280ms, the last in place by 450. */
const ARRIVE = { ms: 280, last: 450, step: 22, wait: 96 } as const;

/** The share of the chart one stroke takes: at most 0.4, less when a hole runs further, so no bar leaves its side. */
export function barScale(avgs: readonly number[]): number {
  const over = Math.max(0, ...avgs);
  const under = Math.max(0, ...avgs.map((v) => -v));
  return Math.min(0.4, over ? 0.48 / over : 1, under ? 0.36 / under : 1);
}

/** What a hole's bar is: none played, a line for level, or over and under. */
export function barKind(avg: number | null): 'none' | 'level' | 'under' | 'over' | 'costs' {
  if (avg == null) return 'none';
  if (Math.abs(avg) < LEVEL) return 'level';
  if (avg < 0) return 'under';
  return avg >= COSTS ? 'costs' : 'over';
}

export function HoleBars({ holes, selected, onSelect, set }: { holes: readonly ChCourseHole[]; selected: number; onSelect: (n: number) => void; /** Names the rounds counted: another set fades the bars in. */ set: string }) {
  const reduced = useChReducedMotion();
  const opening = useOpening();
  const fade = useFadeOnChange(set, reduced);
  const group = useRef<HTMLDivElement>(null);
  const scrub = useRef<{ x: number; at: number; last: number; on: boolean } | null>(null);
  const scrubbed = useRef(false);
  const gain = mostToGain(holes);
  const count = holes.length;
  const k = barScale(holes.flatMap((h) => (h.stats.avg == null ? [] : [h.stats.avg])));
  useSlidePlate(group, '[data-hole][aria-checked="true"] > .ch-hmap-sel', String(selected), { reduced, still: () => !group.current?.offsetWidth });

  // Once, as the page is opened: the holes in their order and the chosen one last.
  const first = useRef(selected);
  useLayoutEffect(() => {
    const el = group.current;
    if (!opening || !el || typeof el.animate !== 'function') return undefined;
    const bars = Array.from(el.querySelectorAll<HTMLElement>('.ch-hmap-t__b')).sort((a, b) => Number(a.dataset.n === String(first.current)) - Number(b.dataset.n === String(first.current)));
    const step = Math.min(ARRIVE.step, (ARRIVE.last - ARRIVE.wait - ARRIVE.ms) / Math.max(1, bars.length - 1));
    const runs = bars.map((b, i) => b.animate([{ transform: 'scaleY(0)' }, { transform: 'scaleY(1)' }], { duration: ARRIVE.ms, delay: ARRIVE.wait + i * step, easing: CH_EASE_OUT_CSS, fill: 'backwards' }));
    return () => runs.forEach((r) => r.cancel());
  }, [opening]);

  const pick = (n: number) => {
    if (n !== selected) onSelect(n);
  };
  const onKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    const i = holes.findIndex((h) => h.n === selected);
    const to =
      e.key === 'ArrowRight' || e.key === 'ArrowDown' ? (i + 1) % count
      : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? (i + count - 1) % count
      : e.key === 'Home' ? 0
      : e.key === 'End' ? count - 1
      : null;
    if (to == null) return;
    e.preventDefault();
    const n = holes[to]!.n;
    pick(n);
    group.current?.querySelector<HTMLElement>(`[data-hole="${n}"]`)?.focus();
  };
  const under = (x: number): number | null => {
    const r = group.current?.getBoundingClientRect();
    if (!r?.width) return null;
    return holes[Math.max(0, Math.min(count - 1, Math.floor(((x - r.left) / r.width) * count)))]!.n;
  };
  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    scrubbed.current = false;
    scrub.current = e.pointerType === 'touch' ? { x: e.clientX, at: e.timeStamp, last: selected, on: false } : null;
  };
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const s = scrub.current;
    if (!s || (!s.on && Math.abs(e.clientX - s.x) < SCRUB_PX)) return;
    if (!s.on) {
      s.on = scrubbed.current = true;
      hapticScrub('start');
    }
    const n = under(e.clientX);
    if (n == null || n === s.last) return;
    s.last = n;
    if (e.timeStamp - s.at >= 40) {
      s.at = e.timeStamp;
      hapticScrub('step');
    }
    pick(n);
  };
  const onUp = () => {
    if (scrub.current?.on) hapticScrub('end');
    scrub.current = null;
  };

  return (
    // The scrub surface wraps the set: the finger's moves here, the options' keys on each option.
    <div data-ctl="CTL-P011-026" className="ch-hmap" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
      <div ref={group} role="radiogroup" className="ch-hmap__grid" aria-label="Hole by hole, average to par" aria-controls="ch-hmap-detail" style={{ '--ch-hmap-n': count } as CSSProperties}>
        {holes.map((h) => {
          const on = h.n === selected;
          const avg = h.stats.avg;
          const kind = barKind(h.stats.n ? avg : null);
          return (
            <button data-ctl="CTL-P011-025"
              key={h.n}
              type="button"
              role="radio"
              aria-checked={on}
              tabIndex={on ? 0 : -1}
              data-hole={h.n}
              data-rf-hole={h.n}
              className={`ch-hmap-t is-${kind}${on ? ' is-sel' : ''}`}
              aria-label={tileLabel(h, gain === h.n)}
              onKeyDown={onKey}
              onClick={() => {
                // The click that ends a scrub is not a pick of its own.
                if (scrubbed.current) scrubbed.current = false;
                else pick(h.n);
              }}
            >
              {on && <span className="ch-hmap-sel" aria-hidden="true" />}
              {kind !== 'none' && <m.span className="ch-hmap-t__b" data-n={h.n} aria-hidden="true" style={{ opacity: fade, ...({ '--ch-hmap-h': Math.abs(avg ?? 0) * k } as CSSProperties) }} />}
              <span className="ch-hmap-t__n ch-num">{holeLabel(h.n)}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
