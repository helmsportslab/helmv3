'use client';

import Link from 'next/link';
import { ChevronRight, Crosshair } from 'lucide-react';
import type { ChTeamStats } from '../../../data/stats-team';
import { formatFixed, formatSigned } from '../../../lib/format';
import { haptic } from '../../../lib/haptics';
import { plural } from '../../../lib/plural';
import { MIN_SG_ROUNDS } from '../../../lib/stat-definitions';
import { LinkPending } from '../../../shell/LinkPending';
import { Avatar } from '../../../ui/Avatar';
import { Icon } from '../../../ui/Icon';
import { teamPlayerHref } from '../links';
import type { OpenPillar } from './ledger-pillars';
import { shotsProgress, startHere } from './ledger-model';

/**
 * Where to start: the page's answer, and its one green plaque. The part of the game that costs most, what it costs a round, its share
 * of what the team gives away, and the players losing most in it. It opens that part's detail. Nothing is drawn while no part is losing.
 */
export function LedgerStart({ data, onOpen }: { data: ChTeamStats; onOpen: OpenPillar }) {
  const s = startHere(data);
  if (!s) return null;
  const who = s.players.map((p) => `${p.name} ${formatSigned(p.value)}`).join(', ');
  return (
    <button
      data-ctl="CTL-P004-043"
      type="button"
      className="ch-stl-start"
      data-ch-press-scale=".98"
      data-ch-ledger-start=""
      data-ch-opens="start"
      aria-label={`Start with ${s.pillar.name}: it costs ${formatFixed(s.cost)} strokes a round${s.share != null ? `, ${s.share}% of the gap` : ''}.${who ? ` Losing most: ${who}.` : ''} Open details`}
      onClick={() => {
        haptic('press');
        onOpen(s.pillar, 'start');
      }}
    >
      <span className="ch-stl-start__head" aria-hidden="true">
        <span className="ch-stl-seat is-on-green">
          <Icon icon={Crosshair} size={16} />
        </span>
        <b>Start with {s.pillar.name.toLowerCase()}</b>
        <Icon icon={ChevronRight} size={16} className="ch-stl-start__chev" />
      </span>
      <span className="ch-stl-start__fig" aria-hidden="true">
        <span className="ch-stl-start__v ch-num">{formatFixed(s.cost)}</span>
        <span>
          strokes a round lost to the Tour
          {s.share != null && <b>{s.share}% of the gap</b>}
        </span>
      </span>
      {s.players.length > 0 && (
        <span className="ch-stl-start__who" aria-hidden="true">
          {s.players.map((p) => (
            <span key={p.id}>
              <Avatar name={p.name} id={p.id} size="sm" />
              <span>{p.name}</span>
              <b className="ch-num">{formatSigned(p.value)}</b>
            </span>
          ))}
        </span>
      )}
    </button>
  );
}

const SHOWN = 6;

/** With no strokes gained on the page yet: who has posted rounds with shots, three marks a player, so the coach knows who to ask. */
export function RoundsWithShots({ data }: { data: ChTeamStats }) {
  const rows = shotsProgress(data.grid);
  const more = rows.length - SHOWN;
  return (
    <section className="ch-stl-card ch-stl-shots" data-ch-ledger-card="" aria-labelledby="ch-stl-shots-t">
      <h2 id="ch-stl-shots-t" className="ch-stl-title">
        Rounds with shots
      </h2>
      <p className="ch-stl-sub">A player with {MIN_SG_ROUNDS} shows where the strokes go</p>
      <ul className="ch-stl-shots__rows">
        {rows.slice(0, SHOWN).map((r) => (
          <li key={r.id}>
            <Link data-ctl="CTL-P004-044" href={teamPlayerHref(r.id, data.filter)} className="ch-stl-mrow" aria-label={`${r.name}: ${r.have} of ${MIN_SG_ROUNDS} rounds with shots. Open their stats`}>
              <Avatar name={r.name} id={r.id} size="sm" />
              <span className="ch-stl-mrow__who" aria-hidden="true">
                <b>{r.name}</b>
                <span>{plural(r.rounds, 'round')} posted</span>
              </span>
              <span className="ch-stl-pips" aria-hidden="true">
                {Array.from({ length: MIN_SG_ROUNDS }, (_, i) => (
                  <i key={i} className={i < r.have ? 'is-posted' : undefined} />
                ))}
              </span>
              <span className="ch-stl-shots__n ch-num" aria-hidden="true">
                {r.have} of {MIN_SG_ROUNDS}
              </span>
              <LinkPending />
            </Link>
          </li>
        ))}
      </ul>
      {more > 0 && <p className="ch-stl-sub">And {more} more among the players below.</p>}
    </section>
  );
}
