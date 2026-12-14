'use client';

import type { ReactElement } from 'react';
import Link from 'next/link';
import { CalendarDays, Medal, TrendingUp } from 'lucide-react';
import type { ChTeamStats } from '../../../data/stats-team';
import { formatSigned } from '../../../lib/format';
import { pluralWord } from '../../../lib/plural';
import { Avatar } from '../../../ui/Avatar';
import { Icon } from '../../../ui/Icon';
import { LinkPending } from '../../../shell/LinkPending';
import { legDetailHref } from '../links';
import { LEGS_LIST } from '../legs';
import { LEDGER_LEG_PILLARS } from './ledger-pillars';
import { daysUntil, focusLine, sgTone, shortDay } from './ledger-model';

/**
 * The three tiles (SPEC 3, Tiles): Biggest mover, Best round this season, Up next. Each is from the page's own data, and a tile
 * with nothing true to say is left out (SCREENS 11 and 12) rather than drawn empty. A failed tournaments read keeps Up next with
 * its quiet line (SCREENS 10).
 */
export function LedgerTiles({ data, phone = false }: { data: ChTeamStats; phone?: boolean }) {
  const tiles = [
    hasMover(data) && <MoverTile key="mover" data={data} />,
    hasBest(data) && <BestTile key="best" data={data} />,
    hasNext(data) && <NextTile key="next" data={data} />,
  ].filter((t): t is ReactElement => !!t);
  if (!tiles.length) return null;
  return (
    <div className={phone ? 'ch-stl-tiles is-phone' : 'ch-stl-tiles'} role={phone ? 'list' : undefined}>
      {tiles.map((t) => (phone ? <div role="listitem" key={t.key}>{t}</div> : t))}
    </div>
  );
}

const hasMover = (d: ChTeamStats) => !!d.mover;
const lowRound = (d: ChTeamStats) => d.bests.find((b) => b.label === 'Low round') ?? null;
const hasBest = (d: ChTeamStats) => !!lowRound(d);
const hasNext = (d: ChTeamStats) => d.eventsError === true || !!d.nextEvent;

function TileHead({ icon, title, tone }: { icon: typeof Medal; title: string; tone: 'green' | 'brass' }) {
  return (
    <span className="ch-stl-tile__head">
      <span className={`ch-stl-tile__ic is-${tone}`} aria-hidden="true">
        <Icon icon={icon} size={16} />
      </span>
      <b>{title}</b>
    </span>
  );
}

function MoverTile({ data }: { data: ChTeamStats }) {
  const m = data.mover!;
  const leg = LEDGER_LEG_PILLARS.find((p) => p.kind.leg === m.leg);
  const tone = sgTone(m.delta);
  return (
    <Link data-ctl="CTL-P004-034" href={legDetailHref(m.playerId, data.filter, LEGS_LIST[m.leg]!)} className="ch-stl-card ch-stl-tile" data-ch-ledger-card="" aria-label={`Biggest mover: ${m.name}, ${leg?.name ?? 'a leg'} ${formatSigned(m.delta)} a round, newer rounds against older. Open their ${leg?.name ?? ''} detail`}>
      <TileHead icon={TrendingUp} title="Biggest mover" tone="green" />
      <span className="ch-stl-tile__who" aria-hidden="true">
        <Avatar name={m.name} id={m.playerId} size="sm" />
        <span>
          <b>{m.name}</b>
          <span>{leg?.name}, newer rounds vs older</span>
        </span>
      </span>
      <span className={`ch-stl-tile__v ch-num is-${tone}`} aria-hidden="true">
        {formatSigned(m.delta)}
      </span>
      <LinkPending />
    </Link>
  );
}

function BestTile({ data }: { data: ChTeamStats }) {
  const b = lowRound(data)!;
  const [score, toPar] = [b.value.replace(/\s*\(.*\)$/, ''), /\(([^)]+)\)/.exec(b.value)?.[1]];
  return (
    <a data-ctl="CTL-P004-035" href="#ch-stl-bests" className="ch-stl-card ch-stl-tile" data-ch-ledger-card="" aria-label={`Best round this season: ${b.name}, ${b.value}, ${b.meta}. Go to Season bests`}>
      <TileHead icon={Medal} title="Best round this season" tone="brass" />
      <span className="ch-stl-tile__who" aria-hidden="true">
        <Avatar name={b.name} id={b.playerId} size="sm" />
        <span>
          <b>{b.name}</b>
          <span>{b.meta}</span>
        </span>
      </span>
      <span className="ch-stl-tile__v ch-num" aria-hidden="true">
        {score}
        {toPar && <small className={b.under ? 'is-gain' : undefined}> {toPar}</small>}
      </span>
    </a>
  );
}

function NextTile({ data }: { data: ChTeamStats }) {
  const e = data.nextEvent;
  const focus = focusLine(data.biggestGap);
  if (data.eventsError || !e)
    return (
      <div className="ch-stl-card ch-stl-tile">
        <TileHead icon={CalendarDays} title="Up next" tone="green" />
        <p className="ch-stl-sub">Next event didn’t load. Try again.</p>
      </div>
    );
  const days = data.ledgerToday ? daysUntil(data.ledgerToday, e.startDate) : null;
  return (
    <Link data-ctl="CTL-P004-036" href={`/golf/dashboard/tournaments/${e.id}`} className="ch-stl-card ch-stl-tile" data-ch-ledger-card="" aria-label={`Up next: ${e.name}, ${shortDay(e.startDate)}${days != null ? `, in ${days} ${pluralWord(days, 'day')}` : ''}. Open the event`}>
      <TileHead icon={CalendarDays} title="Up next" tone="green" />
      {days != null && (
        <span className="ch-stl-tile__count" aria-hidden="true">
          <span className="ch-num">{days}</span> {pluralWord(days, 'day')}
        </span>
      )}
      <span className="ch-stl-tile__ev" aria-hidden="true">
        <b>{e.name}</b>
        <span>{shortDay(e.startDate)}</span>
      </span>
      {focus && (
        <span className="ch-stl-sub" aria-hidden="true">
          {focus}
        </span>
      )}
      <LinkPending />
    </Link>
  );
}
