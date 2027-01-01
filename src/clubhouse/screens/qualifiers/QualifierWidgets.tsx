'use client';

import Link from 'next/link';
import { Armchair, ArrowRight, CalendarClock, ChartColumn, Crosshair, Hourglass, Medal, Scale, TrendingUp, ListOrdered, User, UserPlus, Users, type LucideIcon } from 'lucide-react';
import { Fragment, useState, type ReactNode } from 'react';
import type { ChQList, ChQListItem } from '../../data/qualifiers';
import { chTrail } from '../../lib/track';
import { formatSigned, formatToPar, printedDelta } from '../../lib/format';
import { chipNames, firstName } from '../../lib/names';
import { Avatar } from '../../ui/Avatar';
import { Icon } from '../../ui/Icon';
import { Tile } from '../../ui/Tile';
import { holdingOf, owingText, placeNumber, resultText, squadPlaces, type ChQBrief, type ChQRoundSpread, hardestText } from './brief';
import { namesOf, type ChRace, type ChSegment } from './board-v2/derive';
import { shortRange, type ChQBoard } from './model';
import { plural, pluralWord } from '../../lib/plural';
import { ToParPlate } from './parts';
import { isPlainClick, noteOpenedFromList } from './return-state';

/**
 * The qualifier's widgets: one fact each, its context, a drawing where the fact has a shape, and the page it opens. Every figure is read
 * off the board the page already holds (brief.ts); a widget with nothing true to say is not drawn.
 */

const LIST = '/golf/dashboard/qualifiers';

/** A card's title beside its icon, in a brass-rimmed seat. */
const Head = ({ icon, children }: { icon: LucideIcon; children: ReactNode }) => (
  <span className="ch-qf-w__t">
    <span className="ch-qf-w__i">
      <Icon icon={icon} size={16} />
    </span>
    {children}
  </span>
);

/** The widget's way on, at its foot. `note`: a link from the list to a qualifier leaves the note its Back steps back by. */
function Go({ href, 'data-ctl': ctl, note, children }: { href: string; 'data-ctl': string; note?: string; children: ReactNode }) {
  return (
    <Link
      data-ctl={ctl}
      prefetch={false}
      href={href}
      className="ch-qf-w__go"
      onClick={(e) => {
        chTrail('qualifiers widget open', { ctl });
        if (note && isPlainClick(e)) noteOpenedFromList(note);
      }}
    >
      {children}
      <Icon icon={ArrowRight} size={14} />
    </Link>
  );
}

const Said = ({ segments }: { segments: readonly ChSegment[] }) => (
  <>
    {segments.map((s, i) => (s.bold ? <b key={i}>{s.text}</b> : <Fragment key={i}>{s.text}</Fragment>))}
  </>
);

/** Two players this close on the line would cover each other: the second is drawn over the first. */
const DOT_APART = 5;
const LANE = 16;
const TICKS = [-2, 0, 2, 4, 6, 8] as const;

/** The scored field on one line of to par a round, the score line across it. For the eye: the sentence beside it says what it shows. */
export function FieldLine({ race, viewerId }: { race: ChRace; viewerId?: string | null }) {
  const span = race.axis.max - race.axis.min;
  const pct = (x: number) => ((x - race.axis.min) / span) * 100;
  const lanes: number[] = [];
  const dots = [...race.dots]
    .sort((a, b) => a.x - b.x)
    .map((d) => {
      const x = pct(d.x);
      const free = lanes.findIndex((last) => x - last > DOT_APART);
      const lane = free === -1 ? lanes.length : free;
      lanes[lane] = x;
      return { ...d, x, lane };
    });
  const height = Math.max(2, lanes.length) * LANE;
  // They stand on the axis, a level player on the shoulders of the one below; one row alone sits mid-plot.
  const foot = lanes.length > 1 ? LANE / 2 + 1 : height / 2;
  return (
    <div className="ch-qf-fl" aria-hidden="true">
      <div className="ch-qf-fl__plot" style={{ height }}>
        {race.scoreLine != null && (
          <>
            <i className="ch-qf-fl__in" style={{ width: `${pct(race.scoreLine)}%` }} />
            <i className="ch-qf-fl__cut" style={{ left: `${pct(race.scoreLine)}%` }} />
          </>
        )}
        {dots.map((d) => (
          <i key={d.playerId} className="ch-qf-fl__dot" data-zone={d.zone} data-me={(viewerId != null && d.playerId === viewerId) || undefined} style={{ left: `${d.x}%`, top: height - foot - d.lane * LANE }} />
        ))}
      </div>
      <div className="ch-qf-fl__axis ch-num">
        {TICKS.map((t) => (
          <span key={t} style={{ left: `${pct(t)}%` }}>
            {formatToPar(t)}
          </span>
        ))}
      </div>
    </div>
  );
}

/** The squad as seats: a face in each one taken, an open seat for each one not, and the coach's own seats rimmed in brass. */
export function Seats({ squad, picks, taken = [], named = false, level = false }: { squad: number; picks: number; /** A word under each seat: who is in it, or how it is won. */ named?: boolean; /** The seats nobody holds yet are tied for, not empty. */ level?: boolean; taken?: ReadonlyArray<{ playerId: string; name: string } | null> }) {
  const onScore = Math.max(0, squad - picks);
  const names = chipNames(taken.map((t) => t?.name ?? ''));
  return (
    <span className="ch-qf-st" aria-hidden="true">
      {Array.from({ length: squad }, (_, i) => {
        const who = taken[i];
        const seat = (
          <span key={i} className="ch-qf-st__s" data-pick={i >= onScore || undefined} data-open={!who || undefined}>
            {who ? <Avatar name={who.name} id={who.playerId} size="sm" /> : i + 1}
          </span>
        );
        return named ? (
          <span key={i} className="ch-qf-st__n">
            {seat}
            <small>{who ? names[i] : i >= onScore ? 'Pick' : level ? 'Tied' : 'Open'}</small>
          </span>
        ) : (
          seat
        );
      })}
    </span>
  );
}

const dayGap = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/** The facts a strip needs beside the brief: the list's item and the qualifier's own page both have them. */
export type StripItem = Pick<ChQListItem, 'id' | 'status' | 'startDate' | 'endDate' | 'numRounds' | 'squad' | 'picks' | 'entrants' | 'submitted' | 'owed'>;

/**
 * The widgets of one qualifier: who holds the last spot, what is still to come, the low round and the biggest climb. Before the first
 * score it says when it starts, who is in it and the seats to win.
 */
export function QualifierStrip({ item, brief, coach, today, viewerId, from, field }: { /** A player's own page: their rounds against the field's average. */ field?: { gap: number; rounds: number } | null; item: StripItem; brief: ChQBrief | null | undefined; coach: boolean; today?: string; viewerId?: string | null; from: 'list' | 'detail' }) {
  if (!brief) return null;
  const page = `${LIST}/${item.id}`;
  const note = from === 'list' ? item.id : undefined;
  const list = from === 'list';
  const widgets: ReactNode[] = [];

  if (!brief.ranked) {
    if (item.status === 'completed') return null;
    const until = today ? dayGap(today, item.startDate) : null;
    const due = item.owed ?? item.entrants * item.numRounds;
    if (until != null && until > 0) {
      widgets.push(
        <Tile key="starts" level={3} className="ch-qf-w" title={<Head icon={CalendarClock}>Starts in</Head>}>
          <p className="ch-qf-w__fig ch-num">
            <b className="ch-num">{until}</b> {pluralWord(until, 'day')}
          </p>
          <p className="ch-qf-w__sub ch-num">
            {shortRange(item.startDate, item.endDate)} · {plural(item.numRounds, 'round')} each
          </p>
        </Tile>,
      );
    }
    widgets.push(
      <Tile key="field" level={3} className="ch-qf-w" title={<Head icon={Users}>The field</Head>}>
        <p className="ch-qf-w__fig ch-num">
          <b className="ch-num">{item.entrants}</b> {pluralWord(item.entrants, 'player')}
        </p>
        <p className="ch-qf-w__sub ch-num">{due > 0 ? `${plural(due, 'round')} to come in` : 'No players entered yet'}</p>
        {coach && (
          <Go href={`${page}/edit`} data-ctl="CTL-P009-089" note={note}>
            Edit the field
          </Go>
        )}
      </Tile>,
      <Tile key="seats" level={3} className="ch-qf-w" title={<Head icon={Armchair}>Seats to win</Head>}>
        {item.squad <= 12 && <Seats squad={item.squad} picks={item.picks} />}
        <p className="ch-qf-w__sub ch-num">
          {item.picks ? `${item.squad - item.picks} on score, ${plural(item.picks, 'coach’s pick', 'coach’s picks')}` : `${item.squad} on score`}
        </p>
      </Tile>,
    );
  } else {
    // The qualifier's own page draws the field over its leaderboard, and a player's has "You vs the line": there the margin is a figure.
    if (!list) {
      if (coach && brief.edge) {
        widgets.push(
          <Tile key="line" level={3} className="ch-qf-w is-lead" title={<Head icon={Crosshair}>The last spot</Head>}>
            <p className="ch-qf-w__fig ch-num">
              <b className="ch-num">{brief.edge.gap}</b> {brief.edge.unit}
            </p>
            <p className="ch-qf-w__sub">
              {brief.edge.holder} ahead of {brief.edge.chaser}
            </p>
          </Tile>,
        );
      }
    } else if (brief.race && (brief.line || brief.mine)) {
      widgets.push(
        <Tile key="line" level={3} className="ch-qf-w is-wide is-lead" title={<Head icon={Crosshair}>{coach || !brief.mine ? 'The last spot' : 'You and the line'}</Head>} meta="To par a round">
          <p className="ch-qf-w__say ch-num">{!coach && brief.mine ? (
              brief.mine
            ) : brief.level ? (
              <>
                <b>{brief.level.names}</b> are level for {brief.level.spots > 1 ? `the last ${brief.level.spots} spots` : 'the last spot'}.
              </>
            ) : (
              brief.line && <Said segments={brief.line} />
            )}
          </p>
          <FieldLine race={brief.race} viewerId={viewerId} />
          {coach && (
            <Go href={`${page}/selection`} data-ctl="CTL-P009-090">
              Manage selections
            </Go>
          )}
        </Tile>,
      );
    }
    if (field) {
      widgets.push(
        <Tile key="field" level={3} className="ch-qf-w" title={<Head icon={Scale}>You and the field</Head>}>
          <p className="ch-qf-w__fig ch-num">
            <b className="ch-num">{field.gap === 0 ? 'Level' : Math.abs(field.gap)}</b> {field.gap === 0 ? null : `${Math.abs(field.gap) === 1 ? 'shot' : 'shots'} a round ${field.gap < 0 ? 'better' : 'behind'}`}
          </p>
          <p className="ch-qf-w__sub ch-num">Against the field’s average in your {plural(field.rounds, 'round')}</p>
        </Tile>,
      );
    }
    if (item.status === 'in_progress' && item.owed != null) {
      const owed = item.owed;
      const due = item.submitted + owed;
      widgets.push(
        <Tile key="owed" level={3} className="ch-qf-w" title={<Head icon={Hourglass}>Still to come</Head>}>
          <p className="ch-qf-w__fig ch-num">
            <b className="ch-num">{owed}</b> {pluralWord(owed, 'round')}
          </p>
          {/* On the qualifier's own page the facts draw this bar. */}
          {list && due > 0 && (
            <span className="ch-qf-bar" aria-hidden="true">
              <i style={{ width: `${Math.min(100, (item.submitted / due) * 100)}%` }} />
            </span>
          )}
          <p className="ch-qf-w__sub ch-num">{owed === 0 ? 'Every round is in' : brief.owing.length ? owingText(brief.owing) : `${item.submitted} of ${due} in`}</p>
          {list && coach && (
            <Go href={page} data-ctl="CTL-P009-091" note={note}>
              Leaderboard
            </Go>
          )}
        </Tile>,
      );
    }
    if (brief.low) {
      const low = brief.low;
      widgets.push(
        <Tile key="low" level={3} className="ch-qf-w" title={<Head icon={Medal}>Low round</Head>}>
          <p className="ch-qf-w__fig ch-num">
            <b className="ch-num">{low.strokes}</b> <ToParPlate value={low.toPar} size="card" />
          </p>
          <p className="ch-qf-w__sub ch-num">{[low.isYou ? 'Yours' : low.name, `Round ${low.round}`].filter(Boolean).join(' · ')}</p>
          {low.roundId && (
            <Go href={`/golf/dashboard/rounds/${low.roundId}`} data-ctl="CTL-P009-092">
              Open the round
            </Go>
          )}
        </Tile>,
      );
    }
    if (brief.climb) {
      const climb = brief.climb;
      const you = viewerId != null && climb.playerId === viewerId;
      widgets.push(
        <Tile key="climb" level={3} className="ch-qf-w" title={<Head icon={TrendingUp}>Biggest climb</Head>}>
          <p className="ch-qf-w__fig ch-num">
            <b className="ch-num">{climb.places}</b> {pluralWord(climb.places, 'place')}
          </p>
          <p className="ch-qf-w__sub">{you ? 'You, since the round before' : `${climb.name}, since the round before`}</p>
          {coach && (
            <Go href={`/golf/dashboard/stats?player=${encodeURIComponent(climb.playerId)}`} data-ctl="CTL-P009-093">
              {firstName(climb.name)}’s stats
            </Go>
          )}
        </Tile>,
      );
    }
  }
  if (!widgets.length) return null;
  return (
    <div className="ch-qf-ws" data-n={widgets.length} role="group" aria-label="Highlights">
      {widgets}
    </div>
  );
}

/** In the question that closes a qualifier: the places on score now. What closing moves is said under it (ClosingMoves). */
export function ClosingSquad({ board, squad, picks }: { board: Pick<ChQBoard, 'rows' | 'topScore'> | null | undefined; squad: number; picks: number }) {
  if (!board?.rows.length || squad <= 0 || squad > 12 || board.topScore <= 0) return null;
  const holding = holdingOf(board);
  const level = board.rows.filter((r) => r.state === 'tie');
  return (
    <div className="ch-qf-cs">
      <p>{level.length > 1 ? `On score now, with ${namesOf(level)} level for the rest` : 'On score now'}</p>
      <Seats named squad={squad} picks={picks} taken={holding} level={level.length > 1} />
      <span className="ch-sr-only">{holding.map((p) => p.name).join(', ')}</span>
    </div>
  );
}

/** A finished qualifier's result on its list row: who finished first and by how much, and the squad once it is confirmed (a coach's). */
export function ResultLine({ brief }: { brief: ChQBrief | null | undefined }) {
  if (!brief?.result) return null;
  const { result, squad } = brief;
  return (
    <span className="ch-qf-res ch-num">
      <span className="ch-qf-res__n" aria-hidden="true">
        1
      </span>
      <span className="ch-qf-res__t">
        <b>{result.winners}</b>
        {resultText(result) && <small>{resultText(result)}</small>}
      </span>
      <ToParPlate value={result.toPar} size="card" />
      {squad && squad.length > 0 && (
        <span className="ch-qf-res__sq">
          <span className="ch-sr-only">Squad: {squad.map((p) => p.name).join(', ')}</span>
          <span aria-hidden="true" className="ch-qf-res__av">
            {squad.slice(0, 6).map((p) => (
              <Avatar key={p.playerId} name={p.name} id={p.playerId} size="sm" />
            ))}
            {squad.length > 6 && <small>+{squad.length - 6}</small>}
          </span>
        </span>
      )}
    </span>
  );
}

/** A live or upcoming row's second figure: the leader and how much of it is in. */
export function RowNow({ item }: { item: ChQListItem }) {
  const lead = item.leaders[0];
  const due = item.submitted + (item.owed ?? 0);
  if (!lead && item.status !== 'completed' && item.entrants > 0) {
    return (
      <span className="ch-qf-res ch-num">
        <span className="ch-qf-res__t">
          <b className="ch-num">{plural(item.entrants, 'player')} entered</b>
          <small>{plural(item.numRounds, 'round')} each, none in yet</small>
        </span>
      </span>
    );
  }
  if (item.status !== 'in_progress' || !lead || item.owed == null || due <= 0) return null;
  return (
    <span className="ch-qf-res ch-num">
      <span className="ch-qf-res__t">
        <b>{lead.name}</b>
        <small>
          {lead.position.startsWith('T') ? 'Level in front' : 'Leads'} · {item.submitted} of {due} rounds in
        </small>
        <span className="ch-qf-bar" aria-hidden="true">
          <i style={{ width: `${Math.min(100, (item.submitted / due) * 100)}%` }} />
        </span>
      </span>
      <ToParPlate value={lead.toPar} size="card" />
    </span>
  );
}

/** Across the qualifiers: a coach sees who keeps making the squad, a player their own finishes. Needs two to compare. */
export function SeasonWidget({ data }: { data: Pick<ChQList, 'role' | 'items'> }) {
  if (data.role === 'coach') {
    const { of, players } = squadPlaces(data.items);
    if (of < 2) return null;
    return (
      <Tile level={3} className="ch-qf-w is-season" title={<Head icon={Users}>Squads made</Head>} meta={`${of} confirmed`}>
        <ol className="ch-qf-sm">
          {players.slice(0, 8).map((p) => (
            <li key={p.playerId}>
              <Link data-ctl="CTL-P009-094" prefetch={false} href={`/golf/dashboard/stats?player=${encodeURIComponent(p.playerId)}`} className="ch-qf-sm__r">
                <Avatar name={p.name} id={p.playerId} size="sm" />
                <b>{p.name}</b>
                <span className="ch-qf-bar" aria-hidden="true">
                  <i data-all={p.made === of || undefined} style={{ width: `${(p.made / of) * 100}%` }} />
                </span>
                <span className="ch-num">
                  {p.made}
                  <span className="ch-sr-only"> of {of} squads</span>
                </span>
              </Link>
            </li>
          ))}
        </ol>
        {players.length > 8 && <p className="ch-qf-w__sub ch-num">{players.length - 8} more made one or more</p>}
      </Tile>
    );
  }
  const finishes = data.items
    .filter((i) => i.status === 'completed' && i.brief)
    .flatMap((i) => {
      const place = placeNumber(i.mine?.position ?? null);
      return place == null ? [] : [{ i, place, of: i.brief!.ranked }];
    })
    .sort((a, b) => a.i.startDate.localeCompare(b.i.startDate))
    .slice(-6);
  if (finishes.length < 2) return null;
  const best = Math.min(...finishes.map((f) => f.place));
  return (
    <Tile level={3} className="ch-qf-w is-season" title={<Head icon={ListOrdered}>Your finishes</Head>} meta="Oldest first">
      <ol className="ch-qf-fin">
        {finishes.map(({ i, place, of }) => (
          <li key={i.id}>
            <Link data-ctl="CTL-P009-095" prefetch={false} href={`${LIST}/${i.id}`} className="ch-qf-fin__r" onClick={(e) => isPlainClick(e) && noteOpenedFromList(i.id)}>
              <span className="ch-qf-fin__n">
                <b>{i.name}</b>
                <small className="ch-num">{[shortRange(i.startDate, i.endDate), i.mine?.squad === true ? 'made the squad' : null].filter(Boolean).join(' · ')}</small>
              </span>
              {/* Where you finished in the field: first at the left, last at the right. */}
              <span className="ch-qf-fin__p" aria-hidden="true">
                <i data-best={place === best || undefined} style={{ left: `${of > 1 ? ((place - 1) / (of - 1)) * 100 : 0}%` }} />
              </span>
              <span className="ch-num">
                <b className="ch-num">{i.mine?.position}</b> of {of}
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </Tile>
  );
}

/**
 * How each round played: the field's low, average and high to par on one axis, a round a row, with one player followed down the rows
 * (yours; for a coach, the leader). A row opens the card behind it: your round, or for a coach the low one.
 */
export function RoundSpreads({ spreads, coach, markName }: { spreads: readonly ChQRoundSpread[]; coach: boolean; markName: string | null }) {
  if (!spreads.length) return null;
  const lo = Math.min(0, ...spreads.map((s) => s.low)) - 1;
  const hi = Math.max(0, ...spreads.map((s) => s.high)) + 1;
  const at = (v: number) => `${((v - lo) / (hi - lo)) * 100}%`;
  const step = hi - lo > 14 ? 5 : hi - lo > 7 ? 2 : 1;
  const ticks: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) ticks.push(v);
  const avgText = (n: number) => (printedDelta(n, 1) === 0 ? 'E' : formatSigned(n));
  const marked = markName && spreads.some((s) => s.mark);
  const hard = hardestText(spreads);
  return (
    <Tile className="ch-qf-w ch-qf-rs" title={<Head icon={ChartColumn}>How each round played</Head>} meta="To par">
      {hard && <p className="ch-qf-w__say ch-num">{hard}</p>}
      <ol className="ch-qf-rs__rows">
        {spreads.map((s) => {
          const id = coach ? s.lowId : s.mark?.id;
          const body = (
            <>
              <span className="ch-qf-rs__n">
                <b>Round {s.number}</b>
                <small className="ch-num">{plural(s.cards, 'card')}</small>
                {s.course && <small>{s.course}</small>}
              </span>
              <span className="ch-qf-rs__plot" aria-hidden="true">
                <i className="ch-qf-rs__even" style={{ left: at(0) }} />
                <i className="ch-qf-rs__bar" style={{ left: at(s.low), width: `calc(${at(s.high)} - ${at(s.low)})` }} />
                <i className="ch-qf-rs__avg" style={{ left: at(s.avg) }} />
                {s.mark && <i className="ch-qf-rs__me" style={{ left: at(s.mark.toPar) }} />}
              </span>
              <span className="ch-qf-rs__v ch-num">
                <span>
                  <small>Low</small> {formatToPar(s.low)}
                </span>
                <span>
                  <small>Average</small> <b>{avgText(s.avg)}</b>
                </span>
                <span>
                  <small>High</small> {formatToPar(s.high)}
                </span>
              </span>
              {s.mark && (
                <span className="ch-sr-only">
                  , {markName} {formatToPar(s.mark.toPar)}
                </span>
              )}
            </>
          );
          return (
            <li key={s.number}>
              {id ? (
                <Link data-ctl="CTL-P009-096" prefetch={false} href={`/golf/dashboard/rounds/${id}`} className="ch-qf-rs__r" onClick={() => chTrail('qualifiers round spread open')}>
                  {body}
                  <span className="ch-sr-only">. {coach ? `Open the low round, ${s.lowName}` : 'Open your round'}</span>
                </Link>
              ) : (
                <div className="ch-qf-rs__r">{body}</div>
              )}
            </li>
          );
        })}
      </ol>
      <div className="ch-qf-rs__axis ch-num" aria-hidden="true">
        <span>
          {ticks.map((v) => (
            <i key={v} style={{ left: at(v) }}>
              {formatToPar(v)}
            </i>
          ))}
        </span>
      </div>
      <p className="ch-qf-rs__key" aria-hidden="true">
        <span data-k="bar">Low to high</span>
        <span data-k="avg">Field average</span>
        {marked && <span data-k="me">{markName}</span>}
      </p>
    </Tile>
  );
}

/** One player in a seat: what the seat was won on. */
export interface SeatTaken {
  playerId: string;
  name: string;
  place: string | null;
  toPar: number | null;
}

/**
 * Manage selections' lead: the squad as it stands, a seat a player. The seats on score fill from the standings; the coach's own are
 * rimmed in brass and stay open until a pick fills them.
 */
export function SquadBoard({ onScore, picks, scoreSeats, pickSeats, confirmed }: { onScore: readonly SeatTaken[]; picks: readonly SeatTaken[]; scoreSeats: number; pickSeats: number; confirmed: boolean }) {
  const size = scoreSeats + pickSeats;
  if (size <= 0) return null;
  return (
    <Tile className="ch-qf-w ch-qf-sb" title={<Head icon={Armchair}>{confirmed ? 'The squad' : 'The squad as it stands'}</Head>} meta={`${onScore.length + picks.length} of ${size} filled`}>
      <SquadSeats short onScore={onScore} picks={picks} scoreSeats={scoreSeats} pickSeats={pickSeats} />
    </Tile>
  );
}

/**
 * The seats themselves, named. `short`: the board over the lists, which say each player's place and score themselves; the question that
 * confirms the squad says them in full.
 */
export function SquadSeats({ onScore, picks, scoreSeats, pickSeats, short = false }: { short?: boolean; onScore: readonly SeatTaken[]; picks: readonly SeatTaken[]; scoreSeats: number; pickSeats: number }) {
  // A pick beyond the coach's own seats (a seat on score given away) still shows: nobody chosen is left off the board.
  const rows: Array<{ key: string; who: SeatTaken | null; pick: boolean }> = [
    ...Array.from({ length: Math.max(scoreSeats, onScore.length) }, (_, i) => ({ key: `s${i}`, who: onScore[i] ?? null, pick: false })),
    ...Array.from({ length: Math.max(pickSeats, picks.length) }, (_, i) => ({ key: `p${i}`, who: picks[i] ?? null, pick: true })),
  ];
  // Whoever took a seat since the page opened arrives in it; everyone already seated is just there.
  const names = short ? chipNames(rows.map((r) => r.who?.name ?? '')) : rows.map((r) => r.who?.name ?? '');
  const [seated] = useState(() => new Set([...onScore, ...picks].map((p) => p.playerId)));
  return (
    <ol className="ch-qf-sb__seats" data-short={short || undefined}>
      {rows.map(({ key, who, pick }, i) => (
        <li key={who?.playerId ?? key} data-new={(who && !seated.has(who.playerId)) || undefined} data-pick={pick || undefined} data-open={!who || undefined}>
          <span className="ch-qf-sb__face">{who ? <Avatar name={who.name} id={who.playerId} size="lg" /> : <Icon icon={pick ? UserPlus : User} size={20} />}</span>
          <b>{who ? names[i] : 'Open'}</b>
          {(!short || pick || !who) && <small>{!pick ? 'On score' : short ? 'Pick' : 'Coach’s pick'}</small>}
          {!short && who && (who.place || who.toPar != null) && (
            <small className="ch-num">
              <span className="ch-sr-only">, place </span>
              {[who.place, who.toPar != null ? formatToPar(who.toPar) : null].filter(Boolean).join(' · ')}
            </small>
          )}
        </li>
      ))}
    </ol>
  );
}

/** The new qualifier drawn from the form as it is filled in: the seats to win, the rounds to expect and how long it runs. */
export function FormPreview({ squad, picks, players, rounds, countBest, startDate, endDate }: { squad: number; picks: number; players: number; rounds: number; countBest: number | null; startDate: string; endDate: string }) {
  // No last day is a qualifier of one day, as the live page reads it.
  const backwards = !!startDate && !!endDate && endDate < startDate;
  const days = startDate && !backwards ? dayGap(startDate, endDate || startDate) + 1 : null;
  const best = countBest != null && countBest < rounds ? countBest : null;
  const each = best ? `best ${best} of ${rounds} count` : rounds > 1 ? `all ${rounds} count` : null;
  const facts: Array<[string, string, string | null]> = [
    ['Rounds to expect', players > 0 && rounds > 0 ? String(players * (best ?? rounds)) : '—', players > 0 && rounds > 0 ? `${plural(players, 'player')}, ${best ? `best ${best} of ${rounds}` : plural(rounds, 'round')} each` : 'Add players and rounds'],
    ['Scoring', rounds > 0 ? (each ? each[0]!.toUpperCase() + each.slice(1) : 'One round') : '—', null],
    ['Runs', days != null ? plural(days, 'day') : '—', backwards ? 'The last day is before the first' : startDate ? shortRange(startDate, endDate || null) : 'Pick a start date'],
  ];
  return (
    <div className="ch-qf-fp">
      {squad > 0 && squad <= 12 && picks <= squad && <Seats squad={squad} picks={picks} />}
      <dl>
        {facts.map(([k, v, sub]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd className="ch-num">
              <b className="ch-num">{v}</b>
              {sub && <small>{sub}</small>}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
