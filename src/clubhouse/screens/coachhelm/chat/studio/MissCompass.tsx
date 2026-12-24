'use client';

import { ArrowUpRight, X } from 'lucide-react';
import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { MISS_DIRECTIONS, type MissDirection } from '@/lib/coachhelm/v3/chat/miss-directions';
import type { MissPatternBlock, MissShotsBlock } from '@/lib/coachhelm/v3/chat/visuals/composition';
import { weekdayMonthDay } from '../../../../lib/dates';
import { haptic } from '../../../../lib/haptics';
import { prepareSelect } from '../../../../lib/haptic-prepare';
import { formatFixed } from '../../../../lib/format';
import { Button } from '../../../../ui/Button';
import { Icon } from '../../../../ui/Icon';
import { Modal } from '../../../../ui/Modal';
import { plural } from '../cards/facts';
import { useMissCompassGate } from './compass-gate';

/**
 * The Miss Compass (CoachHelm Studio Phase 1): where the approach misses finished, by direction, as eight labelled cells around
 * the pin, never as positions on a green (shots store a direction and a distance, not a point). Each cell says its count and its
 * share of the shots with a direction logged; the shots with none are counted apart. Choosing a direction is local: no model
 * call, no request. It opens the shots behind it (newest round first, at most the read's cap with the true count said), each
 * opening its round, and "Ask about these shots" sends the next question with that selection (`shots:<direction>`), which the
 * server checks against the read it stored. Drawn only where Ask's page turns it on (the team flag); `MissPattern` otherwise.
 * In the studio's look (coachhelm-ask-studio.css): rules, not boxes; fills only inside the drawing; and it draws in place, so
 * nothing moves when a direction is chosen, with or without reduced motion.
 */

/** Compass order, long at the top as on the old drawing: [row][column]; the middle is the pin. */
const GRID: ReadonlyArray<ReadonlyArray<MissDirection | null>> = [
  ['long_left', 'long', 'long_right'],
  ['left', null, 'right'],
  ['short_left', 'short', 'short_right'],
];
const AT: Record<MissDirection, [number, number]> = Object.fromEntries(GRID.flatMap((row, r) => row.map((d, c) => [d, [r, c]] as const).filter(([d]) => d !== null))) as Record<MissDirection, [number, number]>;
const MOVE: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };

export const saidDirection = (d: string): string => d.replace('_', ' ');
const Said = (d: string) => saidDirection(d).replace(/^./, (c) => c.toUpperCase());
const yards = (ft: number | null) => (ft == null ? null : `${Math.round(ft / 3)} yd`);
const feet = (ft: number | null) => (ft == null ? null : `${formatFixed(ft, ft < 10 ? 1 : 0)} ft`);

/** A round's page, where the coach's own access to it is checked (the Rounds route and its RLS). */
export const shotRoundHref = (roundId: string): string => `/golf/dashboard/rounds/${encodeURIComponent(roundId)}`;

export function MissCompass({ block, shots, compact }: { block: MissPatternBlock; shots: MissShotsBlock; compact: boolean }) {
  const gate = useMissCompassGate();
  const counts = new Map(block.wedges.map((w) => [w.direction, w.count] as const));
  const count = (d: MissDirection) => counts.get(d) ?? 0;
  const directed = MISS_DIRECTIONS.reduce((a, d) => a + count(d), 0);
  const most = Math.max(0, ...MISS_DIRECTIONS.map(count));
  const share = (d: MissDirection) => (directed ? Math.round((count(d) / directed) * 100) : 0);
  const [picked, setPicked] = useState<MissDirection | null>(null);
  const [focus, setFocus] = useState<MissDirection | null>(null);
  const cells = useRef(new Map<MissDirection, HTMLButtonElement | null>());
  const id = useId();
  const open = MISS_DIRECTIONS.filter((d) => count(d) > 0);
  // One stop in the tab order: the chosen direction, else the one with the most misses.
  const tabStop = picked ?? focus ?? open.slice().sort((a, b) => count(b) - count(a))[0] ?? null;

  const choose = (d: MissDirection) => {
    // A direction picked ticks only when the pick moves (a tap or an arrow key); the one already open stays silent.
    if (d !== picked) haptic('select');
    setPicked(d);
    setFocus(d);
  };
  const onKey = (e: KeyboardEvent<HTMLButtonElement>, from: MissDirection) => {
    const step = MOVE[e.key];
    if (!step) return;
    e.preventDefault();
    // Walk the compass that way to the next direction with misses; at the edge it stays.
    let [r, c] = AT[from];
    for (;;) {
      r += step[0];
      c += step[1];
      if (r < 0 || r > 2 || c < 0 || c > 2) return;
      const next = GRID[r]![c];
      if (next && count(next) > 0) {
        choose(next);
        cells.current.get(next)?.focus();
        return;
      }
    }
  };

  const cell = (d: MissDirection) => {
    const n = count(d);
    const on = picked === d;
    return (
      <button data-ctl="CTL-P013-113"
        key={d}
        ref={(el) => {
          cells.current.set(d, el);
        }}
        type="button"
        role="radio"
        aria-checked={on}
        tabIndex={d === tabStop ? 0 : -1}
        className={'ch-aks-compass__dir' + (n === most && n > 0 ? ' is-most' : '') + (on ? ' is-on' : '')}
        data-dir={d}
        data-ch-press=""
        disabled={n === 0}
        onPointerDown={prepareSelect}
        onClick={() => choose(d)}
        onKeyDown={(e) => onKey(e, d)}
      >
        {/* Named by its face (SWP-02, WCAG 2.5.3), "Long left, 2 shots, 2%": the unit and the pauses are said, not drawn. */}
        <span className="ch-aks-compass__word">
          {Said(d)}
          <span className="ch-sr-only">,</span>
        </span>{' '}
        <b className="ch-aks-compass__n ch-num">
          {n} <span className="ch-sr-only">{n === 1 ? 'shot,' : 'shots,'}</span>
        </b>{' '}
        <small className="ch-aks-compass__share ch-num">{n ? `${share(d)}%` : 'none'}</small>
        {/* Its count against the commonest, as a ruled length: drawn in place, never grown. */}
        <svg className="ch-aks-compass__bar" viewBox="0 0 100 3" preserveAspectRatio="none" aria-hidden="true" focusable="false">
          <rect width={most ? Math.round((n / most) * 1000) / 10 : 0} height="3" />
        </svg>
      </button>
    );
  };

  const kept = picked ? shots.directions[picked] : undefined;
  const askAbout = gate.askAbout;
  // On a phone the sheet would sit over the answer as it arrives: a sent ask closes it. On a desk the drawer stays where it is.
  const onAsk =
    askAbout && picked && kept
      ? () => {
          const sent = askAbout(`Ask about the ${plural(kept.count, 'shot')} that missed ${saidDirection(picked)}`, { evidence_ref: shots.ref, key: `shots:${picked}` });
          if (sent && compact) setPicked(null);
          return sent;
        }
      : undefined;
  // On a phone the ask sits in the sheet's footer, in reach above a list of up to 40; on a desk it ends the drawer.
  const drawer = picked && kept ? <ShotList direction={picked} count={kept.count} rows={kept.shots} cap={shots.cap} headId={`${id}-h`} onAsk={compact ? undefined : onAsk} onClose={() => setPicked(null)} /> : null;

  return (
    <figure className="ch-aks-compass" data-size={compact ? 'compact' : 'full'}>
      <div className="ch-aks-compass__rose" role="radiogroup" aria-label={`Where the misses finished, by direction: ${plural(directed, 'shot')} with a direction logged`}>
        {GRID.map((row, r) =>
          row.map((d, c) =>
            d ? (
              cell(d)
            ) : (
              <span key={`pin-${r}-${c}`} className="ch-aks-compass__pin" aria-hidden="true">
                <svg viewBox="0 0 8 8" focusable="false">
                  <circle cx="4" cy="4" r="4" />
                </svg>
                <span className="ch-num">{block.total}</span>
                <small>shots</small>
              </span>
            ),
          ),
        )}
      </div>
      <figcaption className="ch-num">
        {plural(block.total, 'shot')} · {block.inside_15} inside 15 ft · {block.inside_25} inside 25 ft
        {block.no_direction ? ` · ${block.no_direction} with no direction logged, not in the shares` : ''}. Directions, not places on the green.
      </figcaption>
      {compact ? (
        <Modal open={!!drawer} onClose={() => setPicked(null)} title={picked ? `${plural(kept?.count ?? 0, 'shot')} missed ${saidDirection(picked)}` : 'Shots'} detent={0.62} className="ch-aks-compass__sheet" footer={drawer && onAsk ? <AskKey onAsk={onAsk} /> : undefined}>
          {drawer}
        </Modal>
      ) : (
        drawer
      )}
    </figure>
  );
}

/** The shots behind one direction: date, course, from and left, lie; each row opens its round. */
function ShotList({ direction, count, rows, cap, headId, onAsk, onClose }: { direction: MissDirection; count: number; rows: MissShotsBlock['directions'][string]['shots']; cap: number; headId: string; onAsk?: () => boolean; onClose: () => void }): ReactNode {
  const capped = count > rows.length;
  return (
    <section className="ch-aks-compass__drawer" aria-labelledby={headId} data-dir={direction}>
      <header>
        <h4 id={headId}>
          {plural(count, 'shot')} missed {saidDirection(direction)}
        </h4>
        <button data-ctl="CTL-P013-114" type="button" className="ch-aks-compass__close" aria-label="Close the shots" data-ch-press="" onClick={onClose}>
          <Icon icon={X} size={16} />
        </button>
      </header>
      {capped && <p className="ch-aks-compass__capped">The newest {Math.min(rows.length, cap)} of {count}, by round.</p>}
      <ul className="ch-aks-compass__shots">
        {rows.map((s) => {
          // The round review's own order (RoundReview: "24 ft left"): where it was hit from, then what it left. Never "left 18 ft",
          // which reads as a direction beside "missed right".
          const lie = s.lie_before ? `the ${s.lie_before.replace(/_/g, ' ')}` : null;
          const from = s.from_ft != null ? `${yards(s.from_ft)}${lie ? ` from ${lie}` : ''}` : lie && `from ${lie}`;
          const said = [from, s.left_ft != null && `${feet(s.left_ft)} left`].filter(Boolean).join(' · ');
          const when = s.round_date ? weekdayMonthDay(s.round_date) : 'Undated round';
          // A team-wide read names whose round it was: the player leads, the date and course under it.
          const where = s.player ? [when, s.course].filter(Boolean).join(' · ') : s.course;
          return (
            <li key={s.id}>
              <a data-ctl="CTL-P013-115" className="ch-aks-compass__shot" href={shotRoundHref(s.round_id)} aria-label={`Open the round: ${s.player ? `${s.player}, ` : ''}${when}${s.course ? `, ${s.course}` : ''}${said ? `, ${said}` : ''}`} data-ch-press="">
                <span className="ch-aks-compass__when">
                  <b>{s.player ?? when}</b>
                  {where && <small>{where}</small>}
                </span>
                <span className="ch-aks-compass__said ch-num">{said}</span>
                <Icon icon={ArrowUpRight} size={16} />
              </a>
            </li>
          );
        })}
      </ul>
      {onAsk && <AskKey onAsk={onAsk} />}
    </section>
  );
}

function AskKey({ onAsk }: { onAsk: () => boolean }) {
  return (
    <div className="ch-aks-compass__ask">
      <Button data-ctl="CTL-P013-116" variant="secondary" onClick={() => onAsk()}>
        Ask about these shots
      </Button>
    </div>
  );
}
