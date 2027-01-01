'use client';

/* eslint-disable jsx-a11y/no-redundant-roles, jsx-a11y/no-interactive-element-to-noninteractive-role -- the desktop board is a
   grid, and Safari drops a table's own roles once its rows stop being display: table, so each is written out */
import { createContext, useContext, useId, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import Link from 'next/link';
import { ChevronDown, ChevronRight, ChevronUp, Trophy } from 'lucide-react';
import { entryPosition } from '../../data/team-events';
import { holeLabel } from '../../data/hole-label';
import type { ChEventEntry, ChEventRound, ChTeamEvent } from '../../data/team-rounds-shape';
import { formatSigned, formatToPar, printedDelta, toParWords } from '../../lib/format';
import { CH_DUR_MS, CH_EASE_OUT_CSS } from '../../lib/motion';
import { firstName } from '../../lib/names';
import { useChMotionMode } from '../../lib/reduced-motion';
import { useChSessionState } from '../../lib/session-state';
import { usePressPrefetch } from '../../shell/use-prefetch-tabs';
import { Avatar } from '../../ui/Avatar';
import type { ContextMenuBind } from '../../ui/ContextMenu';
import { Icon } from '../../ui/Icon';
import { ListPresence, PresenceRow } from '../../ui/ListPresence';
import { Tile } from '../../ui/Tile';
import { ScorePlate } from './frame/ScorePlate';

/**
 * One event's leaderboard on Team rounds (approved design A, 31 Dec 2026): a white card with the event's name, when and where
 * it was played, then place, player, one score plate per round and the total, ranked by the qualifier page's rule
 * (data/team-events.ts). Every round a player has is a link (RND-C40): on desktop each plate opens its round and the rest of
 * the row opens the latest one; on the phone a row of one round opens it, and a longer row opens to its rounds.
 * The list's other cards share the small pieces at the top of this file.
 */

/** A round's score to par on its plate. With no `label` the plate is for the eye: its row or link already says the score. */
export function RoundPlate({ toPar, score, label, share = false, className }: { toPar: number | null; /** Printed when the round has no to par. */ score?: number | null; label?: string; /** The figure its link carries into the round. */ share?: boolean; className?: string }) {
  const text = toPar == null ? (score == null ? '–' : String(score)) : formatToPar(toPar);
  const plate = <ScorePlate toPar={toPar} text={text} label={label ?? ''} className={className} />;
  return share ? <span data-ch-share="round-score">{plate}</span> : plate;
}

/** A plate inside a link that already says the score. */
const BoardPlate = ({ e, r }: { e: ChEventEntry; r: ChEventRound }) => (walkedOff(e, r) ? <RoundPlate toPar={null} /> : <RoundPlate toPar={r.toPar} score={r.score} share />);

/** What a round's own menu needs to know: which round, and the course its label names. */
export interface RoundRef {
  id: string;
  course: string;
}
/** The page's one row menu (Open round, Scorecard), handed to every row that opens a round; none outside the page. */
export const RoundMenu = createContext<((round: RoundRef) => ContextMenuBind) | null>(null);

/** The handlers of a row that opens a round: the page fetched ahead as the finger lands, and the row's menu. */
export function useRoundRow() {
  const press = usePressPrefetch();
  const menu = useContext(RoundMenu);
  return (href: string | null, round: RoundRef) => {
    const ahead = press(href);
    if (!href || !menu) return ahead;
    const bind = menu(round);
    return {
      ...bind,
      ...ahead,
      onPointerDown: (e: PointerEvent<HTMLElement>) => {
        bind.onPointerDown?.(e);
        ahead.onPointerDown?.();
      },
    };
  };
}

/** A click that opens in this tab: only that one leaves the note Back reads (I-24). */
export const plainClick = (e: MouseEvent) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;

/** The round a player walked off: its holes stop part way, so the board draws a dash, not a score like the others'. */
const walkedOff = (e: ChEventEntry, r: ChEventRound) =>
  e.status === 'wd' && r === latestRound(e) && r.holes != null && r.holes < 18 && (r.holes !== 9 || e.wdAfterHole === 9);

/** The rounds a row stands for, so the row a coach comes back from can be found again (I-24). */
export const roundIds = (ids: readonly string[]) => ({ 'data-ch-rounds': ids.join(' ').toLowerCase() });

/**
 * What stands under `box` as far up as its page, with how far each part moves when the box takes its room, and the cards that
 * grow with it: its own, and the one beside it in the same row.
 */
function around(box: HTMLElement): { under: [HTMLElement, number][]; cards: [HTMLElement, number][] } {
  const parts: HTMLElement[] = [];
  for (let at: HTMLElement | null = box; at && !at.classList.contains('ch-trl-page') && at.tagName !== 'MAIN'; at = at.parentElement)
    for (let next = at.nextElementSibling; next; next = next.nextElementSibling) if (next instanceof HTMLElement) parts.push(next);
  const tiles = Array.from(box.closest('.ch-trl-page')?.querySelectorAll<HTMLElement>('.ch-tile') ?? []);
  const tops = () => parts.map((el) => el.getBoundingClientRect().top);
  const tall = () => tiles.map((el) => el.offsetHeight);
  const [open, grown] = [tops(), tall()];
  box.style.display = 'none';
  const [shut, was] = [tops(), tall()];
  box.style.display = '';
  return {
    under: parts.map((el, i): [HTMLElement, number] => [el, open[i]! - shut[i]!]).filter(([, by], i) => Math.abs(by) >= 1 && shut[i]! < window.innerHeight),
    cards: tiles.map((el, i): [HTMLElement, number] => [el, grown[i]! - was[i]!]).filter(([, by]) => by >= 1),
  };
}

/** A card cut `off` its foot, its lower corners still round: the room round its other sides keeps its shadow. */
function footAt(card: HTMLElement, off: number): string {
  const [w, h, r] = [card.offsetWidth + 1, card.offsetHeight + 1 - off, parseFloat(getComputedStyle(card).borderBottomLeftRadius) || 0];
  return `path("M-40 -40H${w + 40}V${h - r}H${w}A${r} ${r} 0 0 1 ${w - r} ${h}H${r - 1}A${r} ${r} 0 0 1 -1 ${h - r}H-40Z")`;
}

/** Slides `box` open or shut from wherever it stands: the rows below move by transform, the box is uncovered at their pace, its words fade, its card's foot goes with them. */
function slide(box: HTMLElement, open: boolean, running: Animation[]): Animation[] {
  const cut = running.length ? Number(/([\d.]+)%/.exec(getComputedStyle(box).clipPath)?.[1] ?? 0) / 100 : open ? 1 : 0;
  const ink = running.length && box.firstElementChild ? Number(getComputedStyle(box.firstElementChild).opacity) : open ? 0 : 1;
  for (const a of running) a.cancel();
  const to = open ? 0 : 1;
  const time = { duration: CH_DUR_MS.base, easing: CH_EASE_OUT_CSS, fill: 'both' as const };
  const words = box.firstElementChild?.animate([{ opacity: ink }, { opacity: 1 - to }], { ...time, duration: CH_DUR_MS.fade });
  const { under, cards } = around(box);
  return [
    box.animate([{ clipPath: `inset(0 0 ${cut * 100}% 0)` }, { clipPath: `inset(0 0 ${to * 100}% 0)` }], time),
    ...(words ? [words] : []),
    ...cards.map(([el, by]) => el.animate([{ clipPath: footAt(el, by * cut) }, { clipPath: footAt(el, by * to) }], time)),
    ...under.map(([el, by]) => el.animate([{ transform: `translateY(${-by * cut}px)` }, { transform: `translateY(${-by * to}px)` }], { ...time, composite: 'add' })),
  ];
}

/** Reduce Motion's way in and out: a fade, with the room there at once. */
const fade = (box: HTMLElement, open: boolean) => [box.animate([{ opacity: open ? 0 : 1 }, { opacity: open ? 1 : 0 }], { duration: CH_DUR_MS.fade, easing: CH_EASE_OUT_CSS, fill: 'both' })];

/**
 * What a row opens to, in place: the rows below slide down as it is uncovered and its words fade in, and closing is the same
 * way back. No height is animated, so no frame of it is laid out. A tap part way turns it round from where it stands. Closed,
 * it is gone from the page, or with `keep` out of reach but still mounted. Reduce Motion fades only; Animations off opens at once.
 */
export function Opens({ open, id, keep = false, className, onShut, children }: { open: boolean; id: string; keep?: boolean; className?: string; /** Called once it has closed. */ onShut?: () => void; children: ReactNode }) {
  const mode = useChMotionMode();
  const [here, setHere] = useState(open);
  const box = useRef<HTMLDivElement>(null);
  const moving = useRef<Animation[]>([]);
  const was = useRef(open);
  const shut = useRef(onShut);
  useLayoutEffect(() => {
    shut.current = onShut;
  });
  if (open && !here) setHere(true);
  useLayoutEffect(() => {
    if (was.current === open) return;
    was.current = open;
    const el = box.current;
    const stop = () => {
      for (const a of moving.current) a.cancel();
      moving.current = [];
    };
    if (mode === 'off' || !el?.animate) {
      stop();
      if (!open) {
        setHere(false);
        shut.current?.();
      }
      return;
    }
    if (mode === 'fade') stop();
    const run = mode === 'fade' ? fade(el, open) : slide(el, open, moving.current);
    moving.current = run;
    // Closed, the box leaves in the frame its motion ends, so the rows below keep the places they slid to.
    run[0]!.finished
      .then(() => {
        if (moving.current !== run) return;
        if (!open) flushSync(() => setHere(false));
        stop();
        if (!open) shut.current?.();
      })
      .catch(() => {}); // Turned round part way: the next run takes over.
  }, [open, mode]);
  if (!here && !keep) return null;
  return (
    <div ref={box} id={id} className={'ch-trl-opens' + (here ? '' : ' is-shut') + (className ? ` ${className}` : '')} inert={!open} aria-hidden={open ? undefined : true}>
      <div className="ch-trl-opens__in">{children}</div>
    </div>
  );
}

/** A card's second line. */
export function CardSub({ children, end, code }: { children: ReactNode; /** A column's own label, over the plates it names. */ end?: string; code?: string }) {
  return (
    <div className="ch-trl-sub">
      <p data-ch-code={code}>{children}</p>
      {end && (
        <span className="ch-trl-sub__end" aria-hidden="true">
          {end}
        </span>
      )}
    </div>
  );
}

/** A card's foot: a quiet note at the start, what opens the rest at the end. */
export function CardFoot({ note, children }: { note?: ReactNode; children?: ReactNode }) {
  return (
    <div className="ch-trl-foot">
      {note != null && <p className="ch-trl-foot__note ch-num">{note}</p>}
      {children}
    </div>
  );
}

/** The dot on a card that waits for the coach's answer. */
export const WaitingDot = () => <i className="ch-trl-dot" aria-hidden="true" />;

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
 * The team's mean to par in each round of the event, and over them all; null under two rounds. `counted` names the rounds the
 * season's figures read, so this line, the season line and the earlier events say one number for one event.
 */
export function roundAverages(event: ChTeamEvent, n: number, counted?: ReadonlySet<string>): { rounds: (number | null)[]; all: number | null } {
  const own = event.board.flatMap((e) => e.rounds.filter((r) => r.toPar != null && !isNine(r) && !walkedOff(e, r) && (!counted || counted.has(r.roundId))));
  const of = (list: readonly ChEventRound[]) => (list.length < 2 ? null : list.reduce((a, r) => a + r.toPar!, 0) / list.length);
  return { rounds: Array.from({ length: n }, (_, i) => of(own.filter((r) => r.n === i + 1))), all: of(own) };
}
const avgText = (v: number | null) => (v == null ? '–' : printedDelta(v, 1) === 0 ? 'E' : formatSigned(v, 1));

/**
 * The lowest round on the board: "Team low −2, Theo, round 2" (a tie keeps the later round). A nine counts only when nobody has a
 * full round, and then says so: 1 under for nine holes doesn't beat even par for eighteen. Null when no round has a to par.
 */
export function teamLow(event: ChTeamEvent): string | null {
  const all = event.board.flatMap((e) => e.rounds.flatMap((r) => (r.toPar == null || walkedOff(e, r) ? [] : [{ r, toPar: r.toPar, who: e.player }])));
  const full = all.filter((x) => !isNine(x.r));
  const from = full.length ? full : all;
  if (!from.length) return null;
  const best = from.reduce((a, b) => (b.toPar <= a.toPar ? b : a));
  return `Team low ${formatToPar(best.toPar)}, ${firstName(best.who)}, round ${best.r.n}${isNine(best.r) ? ', 9 holes' : ''}`;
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
  /** `latest`: the newest event's card. `inside`: the board alone, for a row of Earlier events that opens to it. */
  as?: 'card' | 'latest' | 'inside';
  /** Rows shown before "All N players"; absent shows every row. */
  limit?: number;
  /** One row per player with the round scores wrapped under the name (5 or more rounds). A narrow card folds by itself in CSS. */
  folded?: boolean;
  /** The rounds the season's figures read: the team's line averages these. Absent, every finished round on the board. */
  counted?: ReadonlySet<string>;
  /** The board that leads the page: the brass frame and the trophy. */
  leads?: boolean;
  /** Desktop: a table with a face beside each name. */
  desk?: boolean;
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

/** "Nov 9–10, Finley Golf Club, best 4 count": the total is over the counting rounds only, so the board says how many do. */
export function eventWhen(event: ChTeamEvent): string {
  const rounds = event.roundsPlanned ?? event.roundsPlayed;
  const best = event.countBest != null && event.countBest < rounds ? `best ${event.countBest} count` : null;
  return [dateRange(event.start, event.end), event.course, best].filter(Boolean).join(', ');
}

/** Opens the rest of a long board in place, or folds it back (CH-11927). */
function MoreButton({ open, limit, of, onClick, 'data-ctl': ctl }: { 'data-ctl': string; open: boolean; limit: number | undefined; of: number; onClick: () => void }) {
  return (
    <button data-ctl={ctl} type="button" className="ch-trl-more" aria-expanded={open} onClick={onClick} data-ch-code="CH-11927">
      {open ? `Show top ${limit}` : `All ${of} players`}
      <Icon icon={open ? ChevronUp : ChevronDown} size={14} />
    </button>
  );
}

/**
 * A card's rows, cut short at `limit`: the rest slides open under them and folds back, and the button keeps
 * the focus. Kept with the page under `name`, so Back from a round comes back to the same rows (I-24).
 */
export function CutRows({ name, label, limit, rows, head, 'data-ctl': ctl }: { 'data-ctl': string; name: string; label: string; limit: number; rows: readonly ReactNode[]; /** A table's head: the rows are its body. */ head?: ReactNode }) {
  const [open, setOpen] = useChSessionState(name, false);
  const id = useId();
  const cut = rows.length > limit;
  const lists = (
    <>
      <ul className="ch-trl-rows" aria-label={label}>
        {rows.slice(0, limit)}
      </ul>
      {cut && (
        <Opens open={open} id={id}>
          <ul className="ch-trl-rows is-rest" aria-label={`${label}, the rest`}>
            {rows.slice(limit)}
          </ul>
        </Opens>
      )}
    </>
  );
  return (
    <>
      {head ? (
        <div className="ch-trd-tbl is-list">
          {head}
          {lists}
        </div>
      ) : (
        lists
      )}
      {cut && (
        <CardFoot>
          <button data-ctl={ctl} type="button" className="ch-trl-more" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen((o) => !o)}>
            {open ? 'Show fewer' : `Show all ${rows.length}`}
            <Icon icon={open ? ChevronUp : ChevronDown} size={14} />
          </button>
        </CardFoot>
      )}
    </>
  );
}

/** A name longer than this takes the smaller size, so it wraps instead of being cut. */
const LONG_NAME = 20;

const NONE_OPEN: readonly string[] = [];

export function EventBoard({ event, picked = null, as = 'card', limit, folded, desk = false, filter = null, counted, leads = false, rowHref, onOpen }: EventBoardProps) {
  // Both are kept for the session, so Back from a round finds the board as it was left.
  const [open, setOpen] = useChSessionState(`board:${event.key}`, false);
  /** Phone: the players whose rows are open to their rounds. */
  const [shown, setShown] = useChSessionState<readonly string[]>(`board-rows:${event.key}`, NONE_OPEN);
  const ids = useId();
  const roundRow = useRoundRow();
  const n = Math.max(1, event.board.reduce((m, e) => Math.max(m, e.rounds.length, 0), event.roundsPlanned ?? 0));
  const all = filter ? event.board.filter((e) => filter.has(e.playerId)) : event.board;
  const cut = limit != null && all.length > limit;
  const top = cut && !open ? all.slice(0, limit) : all;
  const pickedRow = picked ? all.find((e) => e.playerId === picked) : undefined;
  // The picked player is always on screen: after a gap when they sit below the shown rows.
  const gap = !!pickedRow && cut && !open && !top.includes(pickedRow);
  const rows = gap ? [...top, pickedRow] : top;
  const folds = folded ?? n >= 5;
  const label = `${event.name} leaderboard, team order`;
  const lead = event.board.find((e) => e.status === 'ok' && e.position === 1)?.playerId ?? null;
  const columns = { '--ch-trl-n': n } as CSSProperties;
  const numbers = Array.from({ length: n }, (_, i) => i + 1);
  // The team's own line under its players: not under a search, whose rows are only some of them.
  const team = roundAverages(event, n, counted);
  const averages = filter ? [] : team.rounds;
  const averaged = averages.some((v) => v != null);

  const roundName = (r: ChEventRound, e: ChEventEntry) => `Round ${r.n}, ${e.player}, ${walkedOff(e, r) ? 'withdrew' : r.toPar == null ? (r.score ?? 'no score') : formatToPar(r.toPar)}${isNine(r) ? ', 9 holes' : ''}`;
  const facts = (e: ChEventEntry) => {
    const last = latestRound(e);
    return {
      last,
      // A score the coach entered has no round behind it to open.
      href: last && !last.roundId.startsWith('entered:') ? rowHref(last.roundId) : null,
      out: e.status !== 'ok',
      pos: entryPosition(e),
      // A player who doesn't rank has no total to rank by (approved design A).
      total: e.toPar == null || e.status !== 'ok' ? '–' : formatToPar(e.toPar),
    };
  };
  const rowClass = (e: ChEventEntry, link: boolean) => 'ch-trl-br' + (link ? ' is-link' : '') + (picked === e.playerId ? ' is-me' : '') + (lead === e.playerId ? ' is-lead' : '') + (e.status !== 'ok' ? ' is-out' : '') + (e.player.length > LONG_NAME ? ' is-long' : '');
  const who = (e: ChEventEntry) => (
    <>
      {desk && <Avatar name={e.player} id={e.playerId} size="sm" />}
      <span className="ch-trl-nm">
        <b>{e.player}</b>
        {e.status === 'wd' && e.wdAfterHole != null && <small data-ch-code="CH-11926">WD after {holeLabel(e.wdAfterHole)}</small>}
        {e.status === 'dq' && <span className="ch-sr-only">, disqualified</span>}
      </span>
    </>
  );
  const plate = (e: ChEventEntry, i: number, said: boolean) => {
    const r = e.rounds.find((x) => x.n === i);
    if (!r) return e.status === 'ok' ? <RoundPlate toPar={null} label={said ? `No round ${i}` : undefined} /> : <span className="ch-trl-none">–{said && <span className="ch-sr-only"> no round {i}</span>}</span>;
    if (walkedOff(e, r)) return <RoundPlate toPar={null} label={said ? `Round ${i}, withdrew` : undefined} />;
    return <RoundPlate toPar={r.toPar} score={r.score} label={said ? `Round ${i}, ${r.toPar == null ? (r.score ?? 'no score') : toParWords(r.toPar)}` : undefined} />;
  };

  /** Desktop: a table row whose plates are links; the latest round's link covers the row. */
  const deskRow = (e: ChEventEntry) => {
    const { last, href, out, pos, total } = facts(e);
    return (
      <PresenceRow key={e.playerId} as="tr" role="row" className={rowClass(e, href != null)} {...(href ? { 'data-rf-row': '', ...roundIds(e.rounds.map((r) => r.roundId)) } : null)}>
        <td role="cell" className="ch-trl-pos ch-num">
          {pos}
        </td>
        <td role="cell" className="ch-trl-who">
          {who(e)}
        </td>
        {numbers.map((i) => {
          const r = e.rounds.find((x) => x.n === i);
          const to = r && href ? rowHref(r.roundId) : null;
          return (
            <td role="cell" key={i} className="ch-trl-cell">
              {r && to ? (
                <Link data-ctl="CTL-P011-178" prefetch={false} href={to} className={'ch-trl-rl' + (r === last ? ' is-row' : '')} aria-label={roundName(r, e)} onClick={(e) => plainClick(e) && onOpen?.(r.roundId, to)} {...roundRow(to, { id: r.roundId, course: event.course ?? event.name })}>
                  <BoardPlate e={e} r={r} />
                </Link>
              ) : (
                plate(e, i, true)
              )}
            </td>
          );
        })}
        <td role="cell" className={'ch-trl-tot ch-num' + (!out && e.toPar != null && e.toPar < 0 ? ' is-under' : '')}>
          {total}
          {!out && e.total != null && e.toPar != null && (
            <small>
              {e.total}
              <span className="ch-sr-only"> strokes</span>
            </small>
          )}
        </td>
      </PresenceRow>
    );
  };

  /** Phone: a row of one round is its link; a longer one opens to its rounds, since a plate is under a thumb's size. */
  const phoneRow = (e: ChEventEntry) => {
    const { last, href, out, pos, total } = facts(e);
    const toRounds = href != null && e.rounds.length > 1;
    const isOpen = toRounds && shown.includes(e.playerId);
    const listId = `${ids}-${e.playerId}`;
    const body = (
      <>
        <span className="ch-trl-pos ch-num">{pos}</span> <span className="ch-trl-who">{who(e)}</span>{' '}
        <span className="ch-trl-cells">
          {numbers.map((i) => (
            <span key={i} className="ch-trl-cell">
              {plate(e, i, true)}{' '}
            </span>
          ))}
        </span>
        <span className={'ch-trl-tot ch-num' + (!out && e.toPar != null && e.toPar < 0 ? ' is-under' : '')}>
          <span className="ch-sr-only">Total </span>
          {total}
        </span>
      </>
    );
    return (
      <PresenceRow key={e.playerId} as="li" className="ch-trl-li" {...(href ? roundIds(e.rounds.map((r) => r.roundId)) : null)}>
        {toRounds ? (
          <button
            data-ctl="CTL-P011-222"
            type="button"
            className={rowClass(e, true)}
            aria-expanded={isOpen}
            aria-controls={isOpen ? listId : undefined}
            onClick={() => setShown((s) => (s.includes(e.playerId) ? s.filter((id) => id !== e.playerId) : [...s, e.playerId]))}
          >
            {body}
          </button>
        ) : href && last ? (
          <Link data-ctl="CTL-P011-224" prefetch={false} href={href} className={rowClass(e, true)} data-ch-share="round-score" onClick={(e) => plainClick(e) && onOpen?.(last.roundId, href)} {...roundRow(href, { id: last.roundId, course: event.course ?? event.name })}>
            {body}
          </Link>
        ) : (
          <div className={rowClass(e, false)}>{body}</div>
        )}
        {toRounds && (
          <Opens open={isOpen} id={listId}>
            <ul className="ch-trl-subs" aria-label={`${e.player}, rounds`}>
              {e.rounds.map((r) => {
                const to = rowHref(r.roundId);
                if (!to) return null;
                return (
                  <li key={r.roundId}>
                    <Link data-ctl="CTL-P011-223" prefetch={false} href={to} className="ch-trl-subr" aria-label={roundName(r, e)} onClick={(e) => plainClick(e) && onOpen?.(r.roundId, to)} {...roundRow(to, { id: r.roundId, course: event.course ?? event.name })}>
                      <span className="ch-trl-subr__n">
                        Round {r.n}
                        {isNine(r) && <small>9 holes</small>}
                      </span>
                      <b className="ch-num">{r.score}</b>
                      <BoardPlate e={e} r={r} />
                      <Icon icon={ChevronRight} size={16} />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </Opens>
        )}
      </PresenceRow>
    );
  };

  const cls = 'ch-trb-board ch-trl-board' + (desk ? ' is-desk' : '') + (folds ? ' is-fold' : '');
  const board = desk ? (
    <table role="table" className={cls} style={columns} aria-label={label} data-n={n}>
      <thead role="rowgroup">
        <tr role="row" className="ch-trl-br is-head">
          <th role="columnheader" scope="col">
            <span className="ch-sr-only">Position</span>
          </th>
          <th role="columnheader" scope="col">
            Player
          </th>
          {numbers.map((i) => (
            <th role="columnheader" scope="col" key={i} className="ch-trl-cell">
              R{i}
            </th>
          ))}
          <th role="columnheader" scope="col" className="ch-trl-tot">
            Total
          </th>
        </tr>
      </thead>
      <tbody role="rowgroup" className="ch-trb-rows" data-ch-code="CH-11809">
        <ListPresence>
          {rows.flatMap((e, i) =>
            gap && i === rows.length - 1
              ? [
                  <tr key="gap" className="ch-trl-gap" aria-hidden="true">
                    <td>…</td>
                  </tr>,
                  deskRow(e),
                ]
              : [deskRow(e)],
          )}
        </ListPresence>
      </tbody>
      {averaged && (
        <tfoot role="rowgroup">
          <tr role="row" className="ch-trl-br is-avg">
            <td role="cell" />
            <th role="rowheader" scope="row">
              Team average
            </th>
            {averages.map((v, i) => (
              <td role="cell" key={i} className="ch-trl-cell ch-num">
                {avgText(v)}
              </td>
            ))}
            <td role="cell" className="ch-trl-tot ch-num">
              {avgText(team.all)}
              <small>a round</small>
            </td>
          </tr>
        </tfoot>
      )}
    </table>
  ) : (
    <div className={cls} style={columns} data-n={n}>
      <div className="ch-trl-br is-head" aria-hidden="true">
        <span />
        <span>Player</span>
        <span className="ch-trl-cells">
          {numbers.map((i) => (
            <span key={i} className="ch-trl-cell">
              R{i}
            </span>
          ))}
        </span>
        <span className="ch-trl-tot">Total</span>
      </div>
      <ol className="ch-trb-rows" aria-label={label} data-ch-code="CH-11809">
        <ListPresence>
          {rows.flatMap((e, i) =>
            gap && i === rows.length - 1
              ? [
                  <li key="gap" className="ch-trl-gap" aria-hidden="true">
                    …
                  </li>,
                  phoneRow(e),
                ]
              : [phoneRow(e)],
          )}
        </ListPresence>
      </ol>
      {averaged && !folds && (
        <div className="ch-trl-br is-avg">
          <span />
          <span>
            <span className="ch-trl-wide">Team average</span>
            <span className="ch-trl-narrow">Average</span>
          </span>
          <span className="ch-trl-cells">
            {averages.map((v, i) => (
              <span key={i} className="ch-trl-cell ch-num">
                <span className="ch-sr-only">round {i + 1} </span>
                {avgText(v)}
              </span>
            ))}
          </span>
          <span className="ch-trl-tot ch-num">
            <span className="ch-sr-only">a round </span>
            {avgText(team.all)}
          </span>
        </div>
      )}
    </div>
  );

  // The board's notes read as one quiet line: how much of it a search left, the low round, the nines, who isn't ranked.
  const low = teamLow(event);
  const nines = ninesNote(event);
  const unranked = unrankedNote(event);
  const notes = [
    filter && all.length < event.board.length ? { text: `Showing ${all.length} of ${event.board.length}`, code: 'CH-11927' } : null,
    low ? { text: low } : null,
    nines ? { text: nines, code: 'CH-11950' } : null,
    unranked ? { text: unranked, code: 'CH-11926' } : null,
  ].filter((x): x is { text: string; code?: string } => x != null);
  const note = notes.length ? (
    <>
      {notes.map((x, i) => (
        <span key={x.text}>
          <span data-ch-code={x.code}>{x.text}</span>
          {i < notes.length - 1 && (x.text.endsWith('.') ? ' ' : '. ')}
        </span>
      ))}
    </>
  ) : null;
  const more = cut ? (
    as === 'latest' ? (
      <MoreButton data-ctl="CTL-P011-191" open={open} limit={limit} of={all.length} onClick={() => setOpen((o) => !o)} />
    ) : (
      <MoreButton data-ctl="CTL-P011-179" open={open} limit={limit} of={all.length} onClick={() => setOpen((o) => !o)} />
    )
  ) : null;

  if (as === 'inside')
    return (
      <div className="ch-trl-inside">
        <p className="ch-trl-inside__note ch-num">{note}</p>
        <div className="ch-trl-inside__board">
          {board}
          <div className="ch-trl-inside__foot">
            {more}
            {event.href && (
              <Link data-ctl="CTL-P011-180" prefetch={false} href={event.href} className="ch-trl-more" data-rf-row="">
                Open the event
                <Icon icon={ChevronRight} size={14} />
              </Link>
            )}
          </div>
        </div>
      </div>
    );

  return (
    <Tile
      flush
      list
      className="ch-trl-card"
      rank={leads ? 'lead' : undefined}
      icon={leads ? Trophy : undefined}
      title={
        event.href ? (
          <Link data-ctl="CTL-P011-181" prefetch={false} href={event.href} className="ch-trl-name">
            {event.name}
            <Icon icon={ChevronRight} size={16} />
          </Link>
        ) : (
          event.name
        )
      }
    >
      <CardSub>
        {eventWhen(event)}
        <span className="ch-sr-only">, {event.kind}</span>
      </CardSub>
      {board}
      {(note || more) && <CardFoot note={note}>{more}</CardFoot>}
    </Tile>
  );
}
