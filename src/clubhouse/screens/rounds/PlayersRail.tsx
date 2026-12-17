'use client';

import { Check, Users } from 'lucide-react';
import type { ChRailPlayer } from '../../data/team-events';
import { haptic } from '../../lib/haptics';
import { formatFixed } from '../../lib/format';
import { Avatar } from '../../ui/Avatar';
import { Icon } from '../../ui/Icon';
import { RovingRows } from '../../ui/RovingRows';
import { Plate } from './EventBoard';

/** A season average to par to one decimal: "+2.9", "−0.4", "E". */
export function railAverage(v: number): string {
  const r = Math.round(v * 10) / 10;
  return r === 0 ? 'E' : `${r > 0 ? '+' : '−'}${formatFixed(Math.abs(r), 1)}`;
}

/**
 * The desktop Players rail (RD-004): the form grid folded into a picker. An All players row, then a row per roster player: face,
 * name, the last six counted plates (oldest left) and the season average to par, best first (`railOrder`). The picked row is the
 * page's `aria-current`; Up and Down walk the rows and Enter picks. Sticky beside the boards.
 */
export function PlayersRail({ rows, picked, onPick }: { rows: readonly ChRailPlayer[]; picked: string | null; onPick: (id: string | null) => void }) {
  // Picking is silent on a pointer; on a touch device the same selection tick fires here, once (the page's one haptic call for it).
  const pick = (id: string | null) => {
    haptic('select');
    onPick(id);
  };
  return (
    <aside className="ch-trb-rail" aria-label="Players" data-ch-code="CH-11931">
      <div className="ch-trb-rail__head">
        <h2>Players</h2>
        <p>Average to par · last 6 counted</p>
      </div>
      <div className="ch-trb-rail__list">
        <button data-ctl="CTL-P011-188" type="button" className={'ch-trb-pl is-all' + (picked == null ? ' is-me' : '')} aria-current={picked == null ? 'true' : undefined} onClick={() => pick(null)}>
          <span className="ch-trb-pl__face" aria-hidden="true">
            <Icon icon={Users} size={16} />
          </span>
          <span className="ch-trb-pl__nm">
            <b>All players</b>
            <small>{rows.length} on the roster</small>
          </span>
          {picked == null && <Icon icon={Check} size={16} className="ch-trb-pl__ok" />}
        </button>
        {rows.map((p) => (
          <button data-ctl="CTL-P011-189" key={p.id} type="button" className={'ch-trb-pl' + (picked === p.id ? ' is-me' : '')} aria-current={picked === p.id ? 'true' : undefined} onClick={() => pick(p.id)}>
            <Avatar name={p.name} id={p.id} size="sm" />
            <span className="ch-trb-pl__nm">
              <b>{p.name}</b>
              {p.plates.length ? (
                <span className="ch-trb-pl__plates" aria-hidden="true">
                  {[...p.plates].reverse().map((r) => (
                    <Plate key={r.id} toPar={r.toPar} text={r.toPar == null ? String(r.score) : undefined} className="ch-trb-mp" />
                  ))}
                </span>
              ) : (
                <small>No counted rounds</small>
              )}
            </span>
            <span className={'ch-trb-pl__avg ch-num' + (p.avgToPar != null && p.avgToPar < 0 ? ' is-under' : '')}>{p.avgToPar == null ? '–' : railAverage(p.avgToPar)}</span>
          </button>
        ))}
      </div>
      <RovingRows selector=".ch-trb-pl" within=".ch-trb-rail" />
    </aside>
  );
}
