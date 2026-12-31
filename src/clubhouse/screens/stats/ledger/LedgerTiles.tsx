'use client';

import type { ReactElement } from 'react';
import Link from 'next/link';
import { ArrowDown, ArrowUp, CalendarDays, Medal, Users } from 'lucide-react';
import type { ChLedgerMover } from '../../../data/stats-ledger';
import type { ChTeamStats } from '../../../data/stats-team';
import { formatFixed, formatSigned } from '../../../lib/format';
import { haptic } from '../../../lib/haptics';
import { pluralWord } from '../../../lib/plural';
import { useRefresh } from '../../../lib/use-refresh';
import { Avatar } from '../../../ui/Avatar';
import { Icon } from '../../../ui/Icon';
import { InlineNotice } from '../../../ui/Notices';
import { LinkPending } from '../../../shell/LinkPending';
import { legDetailHref, teamPlayerHref } from '../links';
import { LEGS_LIST } from '../legs';
import { LEDGER_LEG_PILLARS } from './ledger-pillars';
import { daysUntil, focusLine, sgTone, shortDay } from './ledger-model';

/**
 * The three tiles (SPEC 3, Tiles): Biggest movers, Best round this season, Up next. Each is from the page's own data, and a tile
 * with nothing true to say is left out (SCREENS 11 and 12) rather than drawn empty. A failed tournaments read keeps Up next with
 * its quiet line (SCREENS 10).
 */
export function LedgerTiles({ data, phone = false, covered = false }: { data: ChTeamStats; phone?: boolean; covered?: boolean }) {
  const tiles = [
    hasMovers(data) && <MoversTile key="movers" data={data} />,
    hasBest(data) && <BestTile key="best" data={data} />,
    hasNext(data) && <NextTile key="next" data={data} covered={covered} />,
  ].filter((t): t is ReactElement => !!t);
  if (!tiles.length) return null;
  return (
    <div className={phone ? 'ch-stl-tiles is-phone' : 'ch-stl-tiles'} role={phone ? 'list' : undefined}>
      {tiles.map((t) => (phone ? <div role="listitem" key={t.key}>{t}</div> : t))}
    </div>
  );
}

const hasMovers = (d: ChTeamStats) => !!d.movers;
const lowRound = (d: ChTeamStats) => d.bests.find((b) => b.label === 'Low round') ?? null;
const hasBest = (d: ChTeamStats) => !!lowRound(d);
const hasNext = (d: ChTeamStats) => d.eventsError === true || !!d.nextEvent;

function TileHead({ icon, title }: { icon: typeof Medal; title: string }) {
  return (
    <span className="ch-stl-tile__head">
      <span className="ch-stl-tile__ic" aria-hidden="true">
        <Icon icon={icon} size={16} />
      </span>
      <b>{title}</b>
    </span>
  );
}

/** The players whose newer rounds moved past their normal swing, slipping first; the arrow and ink come from the sign. */
function MoversTile({ data }: { data: ChTeamStats }) {
  const movers = data.movers!;
  return (
    <section className="ch-stl-card ch-stl-tile ch-stl-tile--movers" data-ch-ledger-card="" aria-label="Biggest movers">
      <TileHead icon={Users} title="Biggest movers" />
      {movers.length === 0 ? (
        <p className="ch-stl-sub">No one has moved past their normal swing.</p>
      ) : (
        <ul className="ch-stl-mrows">
          {movers.map((m) => (
            <MoverRow key={m.playerId} mover={m} filter={data.filter} />
          ))}
        </ul>
      )}
    </section>
  );
}

function MoverRow({ mover: m, filter }: { mover: ChLedgerMover; filter: ChTeamStats['filter'] }) {
  const leg = LEDGER_LEG_PILLARS.find((p) => p.kind.leg === m.leg)?.name ?? 'a leg';
  const up = m.delta > 0;
  return (
    <li>
      <Link
        data-ctl="CTL-P004-034"
        href={legDetailHref(m.playerId, filter, LEGS_LIST[m.leg]!)}
        className="ch-stl-mrow"
        data-ch-ledger-mover={up ? 'up' : 'down'}
        aria-label={`${m.name}, ${leg}, ${up ? 'better' : 'worse'} by ${formatFixed(Math.abs(m.delta))} a round, newer rounds against older. Open their ${leg} detail`}
      >
        <Avatar name={m.name} id={m.playerId} size="sm" />
        <span className="ch-stl-mrow__who" aria-hidden="true">
          <b>{m.name}</b>
          <span>{leg}, newer rounds vs older</span>
        </span>
        <span className={`ch-stl-mrow__v ch-num is-${sgTone(m.delta)}`} aria-hidden="true">
          <Icon icon={up ? ArrowUp : ArrowDown} size={16} />
          {formatSigned(m.delta)}
        </span>
        <LinkPending />
      </Link>
    </li>
  );
}

function BestTile({ data }: { data: ChTeamStats }) {
  const b = lowRound(data)!;
  const [score, toPar] = [b.value.replace(/\s*\(.*\)$/, ''), /\(([^)]+)\)/.exec(b.value)?.[1]];
  return (
    <Link data-ctl="CTL-P004-035" href={b.roundId ? `/golf/dashboard/rounds/${b.roundId}` : teamPlayerHref(b.playerId, data.filter)} className="ch-stl-card ch-stl-tile" data-ch-ledger-card="" data-ch-press-scale=".98" aria-label={`Best round this season: ${b.name}, ${b.value}, ${b.meta}. ${b.roundId ? 'Open the round' : 'Open their stats'}`}>
      <TileHead icon={Medal} title="Best round this season" />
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
      <LinkPending />
    </Link>
  );
}

/** The tournaments read failed: the tile says so and asks for the page again, which keeps what is on screen until it lands. `covered`: the page's notice has the button. */
function NextFailed({ covered }: { covered: boolean }) {
  const { refresh, refreshing } = useRefresh();
  return (
    <section className="ch-stl-card ch-stl-tile" aria-label="Up next">
      <TileHead icon={CalendarDays} title="Up next" />
      <InlineNotice
        title="Next event didn’t load"
        retrying={refreshing}
        covered={covered}
        onRetry={() => {
          haptic('press');
          refresh();
        }}
      />
    </section>
  );
}

function NextTile({ data, covered }: { data: ChTeamStats; covered: boolean }) {
  const e = data.nextEvent;
  const focus = focusLine(data.biggestGap);
  if (data.eventsError || !e) return <NextFailed covered={covered} />;
  const days = data.ledgerToday ? daysUntil(data.ledgerToday, e.startDate) : null;
  return (
    <Link data-ctl="CTL-P004-036" href={e.source === 'calendar' ? `/golf/dashboard/calendar?date=${e.startDate}&event=${e.id}` : `/golf/dashboard/tournaments/${e.id}`} className="ch-stl-card ch-stl-tile" data-ch-ledger-card="" data-ch-press-scale=".98" aria-label={`Up next: ${e.name}, ${shortDay(e.startDate)}${days != null ? `, in ${days} ${pluralWord(days, 'day')}` : ''}. Open the event`}>
      <TileHead icon={CalendarDays} title="Up next" />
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
