'use client';

import { useId, useState, type CSSProperties } from 'react';
import Link from 'next/link';
import { ChevronDown, ChevronRight, ChevronUp } from 'lucide-react';
import { entryPosition } from '../../data/team-events';
import type { ChEventEntry, ChEventRound, ChTeamEvent } from '../../data/team-rounds-shape';
import { formatToPar } from '../../lib/format';
import { firstName } from '../../lib/names';
import { plural } from '../../lib/plural';
import { usePressPrefetch } from '../../shell/use-prefetch-tabs';
import { Avatar } from '../../ui/Avatar';
import { Icon } from '../../ui/Icon';
import { ListPresence, PresenceRow } from '../../ui/ListPresence';
import { Section } from '../../ui/Section';
import { TypePill } from './parts';
import { shortName } from '../../lib/names';

/**
 * One event's leaderboard on Team rounds (RD-004): Pos | Player | one plate per round | Total, ranked by the qualifier
 * page's rule (data/team-events.ts). Two looks: the plain board (a section on the canvas, a card for the table) and the
 * feature (the latest event's board flat on the green card, with its kicker, title and foot). Every round a player has is a
 * link (RND-C40): on desktop each plate opens its round and the rest of the row opens the latest one; on the phone a row of one
 * round opens it, and a longer row opens to its rounds.
 */

/** A round cell prints its to par (the design page's boards); `strokes` would print the 72 instead. The fill is by to par either way. */
const ROUND_CELL: 'toPar' | 'strokes' = 'toPar';

/** The hole-map tint a round's to par takes (Settled details, Cells). Even par has no fill. */
export function plateTone(toPar: number | null): 'u2' | 'u1' | 'lv' | 'o1' | 'o2' | 'none' {
  if (toPar == null) return 'none';
  return toPar <= -2 ? 'u2' : toPar === -1 ? 'u1' : toPar === 0 ? 'lv' : toPar <= 2 ? 'o1' : 'o2';
}

/** One score plate: the number is always there, so the tint is never the only signal. */
export function Plate({ toPar, text, className, share = false }: { toPar: number | null; text?: string; className?: string; /** The figure its link carries into the round. */ share?: boolean }) {
  return (
    <span data-ch-share={share ? 'round-score' : undefined} className={`ch-trb-p is-${plateTone(toPar)}${className ? ` ${className}` : ''}`}>
      <b className="ch-num">{text ?? (toPar == null ? '–' : formatToPar(toPar))}</b>
    </span>
  );
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Nov 9–10", "Oct 30–Nov 2", "Nov 9" from two yyyy-mm-dd days. */
export function dateRange(start: string, end: string): string {
  const [, sm, sd] = start.split('-').map(Number) as [number, number, number];
  const [, em, ed] = end.split('-').map(Number) as [number, number, number];
  const a = `${MONTHS[sm - 1]} ${sd}`;
  if (start === end || !end) return a;
  return sm === em ? `${a}–${ed}` : `${a}–${MONTHS[em - 1]} ${ed}`;
}

const isNine = (r: Pick<ChEventRound, 'holes'>) => r.holes === 9;

/**
 * The lowest round on the board: "Team low −2 · Theo, round 2" (a tie keeps the later round). A nine counts only when nobody has a
 * full round, and then says so: 1 under for nine holes doesn't beat even par for eighteen. Null when no round has a to par.
 */
export function teamLow(event: ChTeamEvent): string | null {
  const all = event.board.flatMap((e) => e.rounds.flatMap((r) => (r.toPar == null ? [] : [{ r, toPar: r.toPar, who: e.player }])));
  const full = all.filter((x) => !isNine(x.r));
  const from = full.length ? full : all;
  if (!from.length) return null;
  const best = from.reduce((a, b) => (b.toPar <= a.toPar ? b : a));
  return `Team low ${formatToPar(best.toPar)} · ${firstName(best.who)}, round ${best.r.n}${isNine(best.r) ? ', 9 holes' : ''}`;
}

/** Which rounds on the board were nines: "9 holes: Cole round 1, Theo round 2.", a count past three; null when none was. */
export function ninesNote(event: ChTeamEvent): string | null {
  const all = event.board.flatMap((e) => e.rounds.map((r) => ({ r, who: e.player })));
  const nines = all.filter((x) => isNine(x.r));
  if (!nines.length) return null;
  if (nines.length === all.length) return 'Every round was 9 holes.';
  if (nines.length > 3) return `${nines.length} rounds were 9 holes.`;
  return `9 holes: ${nines.map((x) => `${firstName(x.who)} round ${x.r.n}`).join(', ')}.`;
}

/** The roster of an event board the page keeps once a search narrows it: null keeps every player. */
export type BoardFilter = ReadonlySet<string> | null;

export interface EventBoardProps {
  event: ChTeamEvent;
  /** The picked player's id: that row takes the selected fill and is always shown, after a gap when it is below the cut. */
  picked?: string | null;
  /** The board flat on the green card (the latest event), as a feature with its own kicker, title and foot. */
  flat?: boolean;
  /** Rows shown before "All N players"; absent shows every row. */
  limit?: number;
  /** One row per player with the round scores wrapped under the name (5 or more rounds). Text Size folds by itself in CSS. */
  folded?: boolean;
  /** Desktop: a face beside each name. */
  desk?: boolean;
  /** Feature only: the words before the dates, "Latest event" or "Latest event for Theo". */
  kicker?: string;
  /** Players a search keeps; the board then says "Showing N of M" and keeps each row's own position. */
  filter?: BoardFilter;
  /** A round's review link; null when the review is not rebuilt for this coach. */
  rowHref: (roundId: string) => string | null;
  /** A row was opened (the page carries what the row shows ahead into the review). */
  onOpen?: (roundId: string, href: string) => void;
}

/** The round a row opens: the latest the player has in this event. */
const latestRound = (e: ChEventEntry) => (e.rounds.length ? e.rounds.reduce((a, b) => (b.n >= a.n ? b : a)) : null);


/** The board's footnote for players who don't rank: "WD: withdrew during round 2, not ranked." (the design's words); null when everyone ranks. */
export function unrankedNote(event: ChTeamEvent): string | null {
  const out = event.board.filter((e) => e.status !== 'ok');
  if (!out.length) return null;
  if (out.length > 1) return `${out.length} players didn’t finish, not ranked.`;
  const e = out[0]!;
  if (e.status === 'dq') return 'DQ: disqualified, not ranked.';
  const round = e.rounds.length ? e.rounds.reduce((a, b) => (b.n >= a.n ? b : a)).n : null;
  return round != null ? `WD: withdrew during round ${round}, not ranked.` : 'WD: withdrew, not ranked.';
}

export function EventBoard({ event, picked = null, flat = false, limit, folded, desk = false, kicker, filter = null, rowHref, onOpen }: EventBoardProps) {
  const [open, setOpen] = useState(false);
  /** Phone: the players whose rows are open to their rounds. */
  const [shown, setShown] = useState<ReadonlySet<string>>(() => new Set());
  const ids = useId();
  const press = usePressPrefetch();
  const n = Math.max(1, event.board.reduce((m, e) => Math.max(m, e.rounds.length, 0), event.roundsPlanned ?? 0));
  const all = filter ? event.board.filter((e) => filter.has(e.playerId)) : event.board;
  const cut = limit != null && all.length > limit;
  const top = cut && !open ? all.slice(0, limit) : all;
  const pickedRow = picked ? all.find((e) => e.playerId === picked) : undefined;
  // The picked player is always on screen: after a gap when they sit below the shown rows.
  const gap = !!pickedRow && cut && !open && !top.includes(pickedRow);
  const rows = gap ? [...top, pickedRow] : top;
  const unranked = unrankedNote(event);
  const nines = ninesNote(event);
  const folds = folded ?? n >= 5;
  const label = `${event.name} leaderboard, team order`;
  const lead = event.board.find((e) => e.status === 'ok' && e.position === 1)?.playerId ?? null;

  const header = (
    <div className="ch-trb-r is-head" style={{ '--ch-trb-n': n } as CSSProperties} aria-hidden="true">
      <span>Pos</span>
      <span>Player</span>
      <span className="ch-trb-cells">
        {Array.from({ length: n }, (_, i) => (
          <span key={i}>R{i + 1}</span>
        ))}
      </span>
      <span className="ch-trb-tot">Total</span>
    </div>
  );

  const row = (e: ChEventEntry) => {
    const last = latestRound(e);
    // A score the coach entered has no round behind it to open.
    const href = last && !last.roundId.startsWith('entered:') ? rowHref(last.roundId) : null;
    const out = e.status !== 'ok';
    const pos = entryPosition(e);
    const total = e.toPar == null ? '–' : formatToPar(e.toPar);
    const cls = 'ch-trb-r' + (href ? ' is-link' : '') + (picked === e.playerId ? ' is-me' : '') + (lead === e.playerId ? ' is-lead' : '') + (out ? ' is-out' : '');
    // Desktop links each plate; the phone opens a row of two or more rounds to them, since a plate there is under a thumb's size.
    const plateLinks = desk && href != null;
    const toRounds = !desk && href != null && e.rounds.length > 1;
    const isOpen = toRounds && shown.has(e.playerId);
    const roundName = (r: ChEventRound) => `Round ${r.n}, ${e.player}, ${r.toPar == null ? (r.score ?? 'no score') : formatToPar(r.toPar)}${isNine(r) ? ', 9 holes' : ''}`;
    const text = (r: ChEventRound) => (ROUND_CELL === 'strokes' && r.score != null ? String(r.score) : undefined);
    const body = (
      <>
        <span className="ch-trb-pos ch-num">{pos}</span>
        <span className="ch-trb-who">
          {desk && <Avatar name={e.player} id={e.playerId} size="sm" />}
          <span className="ch-trb-nm">
            <b>
              {flat && !desk ? (
                <>
                  <span aria-hidden="true">{shortName(e.player)}</span>
                  <span className="ch-sr-only">{e.player}</span>
                </>
              ) : (
                e.player
              )}
            </b>
            {e.status === 'wd' && e.wdAfterHole != null && <small data-ch-code="CH-11926">WD after {e.wdAfterHole}</small>}
          </span>
        </span>
        <span className="ch-trb-cells">
          {Array.from({ length: n }, (_, i) => {
            const r = e.rounds.find((x) => x.n === i + 1);
            if (!r) return out ? <span key={i} className="ch-trb-p is-out">—</span> : <Plate key={i} toPar={null} />;
            const to = plateLinks ? rowHref(r.roundId) : null;
            if (!to) return <Plate key={i} toPar={r.toPar} text={text(r)} />;
            return (
              <Link key={i} data-ctl="CTL-P011-178" prefetch={false} href={to} className={'ch-trb-rl' + (r === last ? ' is-row' : '')} aria-label={roundName(r)} onClick={() => onOpen?.(r.roundId, to)} {...press(to)}>
                <Plate toPar={r.toPar} text={text(r)} share />
              </Link>
            );
          })}
        </span>
        <span className={'ch-trb-tot ch-num' + (!out && e.toPar != null && e.toPar < 0 ? ' is-under' : '')}>
          {total}
          {desk && e.total != null && e.toPar != null && (
            <small>
              {e.total}
              <span className="ch-sr-only"> strokes</span>
            </small>
          )}
        </span>
      </>
    );
    const wdLabel = e.status === 'wd' ? `, withdrew${e.wdAfterHole != null ? ` after hole ${e.wdAfterHole}` : ''}` : e.status === 'dq' ? ', disqualified' : '';
    const named = `${pos}, ${e.player}${wdLabel}, ${total}`;
    const style = { '--ch-trb-n': n } as CSSProperties;
    const listId = `${ids}-${e.playerId}`;
    return (
      <PresenceRow key={e.playerId} as="li" className="ch-trb-li">
        {toRounds ? (
          <button data-ctl="CTL-P011-222" type="button" className={cls} style={style} aria-expanded={isOpen} aria-controls={isOpen ? listId : undefined} onClick={() => setShown((s) => (s.has(e.playerId) ? new Set([...s].filter((id) => id !== e.playerId)) : new Set([...s, e.playerId])))}>
            {body}
          </button>
        ) : href && !plateLinks ? (
          <Link data-ctl="CTL-P011-224" prefetch={false} href={href} className={cls} style={style} data-ch-share="round-score" onClick={() => last && onOpen?.(last.roundId, href)} {...press(href)}>
            {body}
          </Link>
        ) : (
          <div className={cls} style={style} aria-label={named} role="group">
            {body}
          </div>
        )}
        {isOpen && (
          <ul id={listId} className="ch-trb-sub" aria-label={`${e.player}, rounds`}>
            {e.rounds.map((r) => {
              const to = rowHref(r.roundId);
              if (!to) return null;
              return (
                <li key={r.roundId}>
                  <Link data-ctl="CTL-P011-223" prefetch={false} href={to} className="ch-trb-subr" aria-label={roundName(r)} onClick={() => onOpen?.(r.roundId, to)} {...press(to)}>
                    <span className="ch-trb-subr__n">
                      Round {r.n}
                      {isNine(r) && <small>9 holes</small>}
                    </span>
                    {r.score != null && <span className="ch-num">{r.score}</span>}
                    <Plate toPar={r.toPar} share />
                    <Icon icon={ChevronRight} size={16} />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </PresenceRow>
    );
  };

  const list = (
    <div className={'ch-trb-boardwrap' + (flat ? ' is-flat' : '')}>
      <div className={'ch-trb-board' + (flat ? ' is-flat' : '') + (folds ? ' is-fold' : '')}>
        {header}
        <ol className="ch-trb-rows" aria-label={label} data-ch-code="CH-11809">
          <ListPresence>
            {rows.flatMap((e, i) =>
              gap && i === rows.length - 1
                ? [
                    <li key="gap" className="ch-trb-gap" aria-hidden="true">
                      …
                    </li>,
                    row(e),
                  ]
                : [row(e)],
            )}
          </ListPresence>
        </ol>
        {cut && !flat && (
          <button data-ctl="CTL-P011-179" type="button" className="ch-trb-more" aria-expanded={open} onClick={() => setOpen((o) => !o)} data-ch-code="CH-11927">
            {open ? `Show top ${limit}` : `All ${all.length} players`}
            <Icon icon={open ? ChevronUp : ChevronDown} size={14} />
          </button>
        )}
      </div>
      {filter && all.length < event.board.length && (
        <p className="ch-trb-note" data-ch-code="CH-11927">
          Showing {all.length} of {event.board.length}
        </p>
      )}
      {unranked && (
        <p className="ch-trb-note" data-ch-code="CH-11926">
          {unranked}
        </p>
      )}
      {nines && (
        <p className="ch-trb-note" data-ch-code="CH-11950">
          {nines}
        </p>
      )}
    </div>
  );

  const rounds = event.roundsPlanned ?? event.roundsPlayed;
  const course = event.course ? `${event.course} · ` : '';
  // The total is over the counting rounds only, so the board says how many do.
  const best = event.countBest != null && event.countBest < rounds ? ` · best ${event.countBest} count` : '';

  if (flat) {
    const low = teamLow(event);
    return (
      <section className="ch-feat ch-trb-feat" aria-label={`${event.name}, latest event`}>
        <span className="ch-feat__k">
          <span className="ch-feat__kicker">
            {kicker ?? 'Latest event'} · {dateRange(event.start, event.end)}
          </span>
          <span className="ch-feat__chip">{event.kind === 'qualifier' ? 'Qualifier' : 'Tournament'}</span>
        </span>
        <h2 className="ch-feat__title ch-trb-ft">{event.name}</h2>
        <span className="ch-feat__line">
          {course}
          {plural(event.board.length, 'player')} · {plural(rounds, 'round')}
          {best}
        </span>
        {list}
        <div className="ch-feat__foot ch-trb-foot">
          {low && <span className="ch-trb-low ch-num">{low}</span>}
          {/* The design's "All 5 players ›": the event's own page when it has one, else the board's expand toggle (when rows are cut). */}
          {event.href ? (
            <Link data-ctl="CTL-P011-180" prefetch={false} href={event.href} className="ch-trb-open" data-ch-code="CH-11927">
              {`All ${all.length} players`}
              <Icon icon={ChevronRight} size={14} />
            </Link>
          ) : cut ? (
            <button data-ctl="CTL-P011-191" type="button" className="ch-trb-open" aria-expanded={open} onClick={() => setOpen((o) => !o)} data-ch-code="CH-11927">
              {open ? `Show top ${limit}` : `All ${all.length} players`}
              <Icon icon={open ? ChevronUp : ChevronRight} size={14} />
            </button>
          ) : null}
        </div>
      </section>
    );
  }

  const title = event.href ? (
    <Link data-ctl="CTL-P011-181" prefetch={false} href={event.href} className="ch-trb-hl">
      <span className="ch-trb-t">{event.name}</span>
    </Link>
  ) : (
    <span className="ch-trb-t">{event.name}</span>
  );
  return (
    <Section
      id={`ch-trb-${event.key.replace(/\W+/g, '-')}`}
      className="ch-trb-ev"
      title={title}
      meta={`${dateRange(event.start, event.end)}${event.course ? ` · ${event.course}` : ''}${best}`}
      actions={
        <>
          <TypePill type={event.kind} />
          {event.href && <Icon icon={ChevronRight} size={16} className="ch-trb-go" />}
        </>
      }
    >
      {list}
    </Section>
  );
}
