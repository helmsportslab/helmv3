'use client';

import { useLayoutEffect, useRef, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode, type SyntheticEvent } from 'react';
import Link from 'next/link';
import { Ellipsis, Trash2 } from 'lucide-react';
import { holeLabel } from '../../data/hole-label';
import { countsTowardAverage, type ChLibraryRound, type ChRoundsSeason, type ChRoundType, type ChTeeColor, type ChUnfinishedRound } from '../../data/rounds-shape';
import type { ChRoundEvent } from '../../data/rounds-story';
import { formatFixed, formatToPar, NO_DATA } from '../../lib/format';
import { CH_EASE_IOS_CSS } from '../../lib/motion';
import { chReturning } from '../../lib/pop-mark';
import { chMotionModeNow } from '../../lib/reduced-motion';
import { Badge } from '../../ui/Badge';
import { Button, IconButton } from '../../ui/Button';
import type { ContextMenuBind } from '../../ui/ContextMenu';
import { Menu, type MenuItem } from '../../ui/Menu';
import { NoData } from '../../ui/NoData';
import { OFFLINE_LINE, useOfflineRetry } from '../../ui/Retry';

import { dateOf, TYPE_LABEL } from './labels';
import { zoneFormat } from '../../lib/zone-format';
import { parColumns } from '../../lib/chart';
import { usePressPrefetch } from '../../shell/use-prefetch-tabs';
import { ScorePlate } from './frame/ScorePlate';

export { dateOf, TYPE_LABEL };
// A calendar day is read in UTC (the noon-UTC convention). Each kind is built once (lib/zone-format.ts): a book of rounds labels
// every row, and a formatter per label was most of the list's first render (F-0010).
const MONTH_YEAR = { month: 'long', year: 'numeric' } as const;
const MONTH_DAY = { month: 'short', day: 'numeric' } as const;
export const monthLabel = (iso: string) => zoneFormat('en-US', 'UTC', 'month-year', MONTH_YEAR).format(dateOf(iso));
export const shortDay = (iso: string) => zoneFormat('en-US', 'UTC', 'month-day', MONTH_DAY).format(dateOf(iso));

/**
 * The tee's colour as a dot. `slot`: a list whose rows line up on the dot keeps its place when the tee's colour isn't known
 * (Team rounds: "Championship tees" started 16px left of every other row; phone premium sweep, 12 Nov 2026). The slot is
 * empty, not an outlined dot, which would read as White.
 */
export function TeeSwatch({ color, slot = false }: { color: ChTeeColor | null; slot?: boolean }) {
  if (color) return <i className={`ch-rd-tee ch-rd-tee--${color}`} aria-hidden="true" />;
  return slot ? <i className="ch-rd-tee ch-rd-tee--none" aria-hidden="true" /> : null;
}

export function TypePill({ type }: { type: ChRoundType | null }) {
  return type ? <span className={`ch-rd-pill is-${type}`}>{TYPE_LABEL[type]}</span> : null;
}

/** A round the season's figures read: 18 holes, countable, and not practice. */
export const inSeasonFigures = (r: ChLibraryRound) => r.holes === 18 && r.countable !== false && countsTowardAverage(r);

/** "Qualifier", "9-hole practice"; a round with no type says how long it was. */
const kindOf = (r: Pick<ChLibraryRound, 'type' | 'holes'>) => {
  const word = r.type ? TYPE_LABEL[r.type] : null;
  if (r.holes === 18) return word ?? '18 holes';
  return word ? `${r.holes}-hole ${word.toLowerCase()}` : `${r.holes} holes`;
};

const COUNT = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
/** A score to par in words: "one over", "even par". Past ten it is the number, "12 over". */
export function toParWords(v: number): string {
  if (v === 0) return 'even par';
  const n = Math.abs(v);
  return `${COUNT[n] ?? n} ${v < 0 ? 'under' : 'over'}`;
}

/* ---------- The round in progress ---------- */

/** One bar a hole: played, the next one, and the rest. CH-11802: hidden from screen readers; the panel says it in words. */
function HoleBars({ round }: { round: ChUnfinishedRound }) {
  const played = new Set(round.played.map((h) => h.n));
  return (
    <div className={'ch-rd-strip' + (round.holesError ? ' is-unread' : '')} aria-hidden="true">
      {Array.from({ length: round.holes }, (_, i) => (
        <i key={i} className={round.holesError ? undefined : played.has(i + 1) ? 'is-played' : i + 1 === round.nextHole ? 'is-next' : undefined} />
      ))}
    </div>
  );
}

/** The bind of a part that draws a portal inside itself: it hears only what happened in its own box. */
function onlyOwn(bind: ContextMenuBind): ContextMenuBind {
  return Object.fromEntries(
    Object.entries(bind).map(([k, on]) => [
      k,
      (e: SyntheticEvent<HTMLElement>) => {
        if (e.currentTarget.contains(e.target as Node)) (on as (e: SyntheticEvent<HTMLElement>) => void)(e);
      },
    ]),
  ) as unknown as ContextMenuBind;
}

/** How far the round is, in one line; null when its holes didn't load. */
function progress(r: ChUnfinishedRound): string | null {
  if (r.holesError) return null;
  if (r.sameDayPosted) return 'Finished';
  const thru = r.played.length;
  if (!thru) return 'Set up, no holes scored yet';
  if (thru >= r.holes) return r.toParThru == null ? 'Every hole is scored' : `Every hole is scored, ${formatToPar(r.toParThru)}`;
  return r.toParThru == null ? `Through ${thru}` : `Through ${thru}, ${toParWords(r.toParThru)}`;
}

/** A read that failed inside the panel: what didn't load, that nothing is lost, and Try again beside whatever still works. */
function PanelFault({ code, title, body, onRetry, retrying, children }: { code: string; title: string; body: string; onRetry: () => void; retrying: boolean; children?: ReactNode }) {
  const { retry, offline } = useOfflineRetry(onRetry, retrying);
  return (
    <div className="ch-rd-fault" role="alert" data-ch-code={code} aria-busy={retrying || undefined}>
      <p className="ch-rd-fault__t">{title}</p>
      <p className="ch-rd-fault__b">{body}</p>
      {offline && (
        <p className="ch-rd-fault__b" data-ch-code="CH-1905">
          {OFFLINE_LINE}
        </p>
      )}
      <div className="ch-rd-unf__f">
        {children}
        <Button data-ctl="CTL-P011-262" variant="secondary" onClick={retry} busy={retrying}>
          {retrying ? 'Trying again…' : 'Try again'}
        </Button>
      </div>
    </div>
  );
}

/**
 * The round in progress, in the masthead's panel (design A, 31 Dec 2026): the course, how far it is, a bar a hole, then
 * Continue or Post round beside who can watch it. Discard is in More. Nothing is drawn when no round is open.
 */
export function UnfinishedCard({
  round,
  error,
  todayIso,
  continueHref,
  onRetry,
  retrying = false,
  onDiscard,
  menu,
  sharing,
  leaving = false,
}: {
  round: ChUnfinishedRound | null;
  error: boolean;
  todayIso: string;
  continueHref: string | null;
  onRetry: () => void;
  /** The retry is in flight (`useRefresh().refreshing`). */
  retrying?: boolean;
  onDiscard: (r: ChUnfinishedRound) => void;
  /** The round's right-click and hold menu (ui/ContextMenu.tsx). */
  menu?: ContextMenuBind;
  /** The round's live-sharing level and the sheet that changes it (P-6, CH-16631); absent until the level is known or where there is nothing to choose. */
  sharing?: { label: string; onChange: () => void };
  /** The last open round, discarded once the server said so, on its way out: drawn, and out of reach. */
  leaving?: boolean;
}) {
  if (error) {
    return (
      <div className="ch-rd-unf">
        <PanelFault code="CH-11202" title="Couldn’t check for a round in progress" body="Any round you started is still saved. Try again." onRetry={onRetry} retrying={retrying} />
      </div>
    );
  }
  if (!round) return null;
  const line = progress(round);
  const go = !continueHref
    ? null
    : round.readyToSubmit
      ? 'Post round'
      : round.nextHole && !round.holesError
        ? `Continue on hole ${holeLabel(round.nextHole)}`
        : 'Continue';
  // The menu's own events reach the panel through React, so a press on one of its rows is not a press on the panel.
  const hold = menu && onlyOwn(menu);
  // A link in view is fetched ahead, so a round that no longer exists has none.
  // On its way out the panel keeps the key's room, as a key that goes nowhere.
  const cta =
    go && continueHref ? (
      // CH-11703: New round, Continue and Post round are primary taps (light, from the shared Button).
      <Button data-ctl="CTL-P011-092" variant="primary" href={leaving ? undefined : continueHref}>
        {go}
      </Button>
    ) : null;
  // The pictures give these two states Try again and no sharing line; Continue and who can watch are one press away here.
  const more: MenuItem[] = [
    ...(round.submitUnchecked && continueHref ? [{ label: 'Continue', href: continueHref }] : []),
    ...(sharing && (round.holesError || round.submitUnchecked) ? [{ label: `Sharing: ${sharing.label.toLowerCase()}`, onSelect: sharing.onChange }] : []),
    { label: 'Discard round', icon: Trash2, danger: true, onSelect: () => onDiscard(round) },
  ];
  return (
    <div className="ch-rd-unf" aria-hidden={leaving || undefined} inert={leaving} {...hold}>
      <div className="ch-rd-unf__top">
        <h2 className="ch-rd-unf__c">{round.course}</h2>
        <Menu
          label={`Actions for the round at ${round.course}`}
          items={more}
          trigger={(t) => <IconButton data-ctl="CTL-P011-091" icon={Ellipsis} variant="ghost" label={`More for the round at ${round.course}`} menu={t} />}
        />
      </div>
      {line && <p className="ch-rd-unf__m">{line}</p>}
      <p className="ch-sr-only">{[round.tee, round.type ? TYPE_LABEL[round.type] : null, `${round.holes} holes`, round.date === todayIso ? 'started today' : `started ${shortDay(round.date)}`].filter(Boolean).join(', ')}</p>
      <HoleBars round={round} />
      {round.sameDayPosted && <p className="ch-rd-unf__why">You already posted a round here that day.</p>}
      {round.holesError ? (
        <PanelFault code="CH-11214" title="This round’s scores didn’t load" body="The round is saved. Try again to see how far you are." onRetry={onRetry} retrying={retrying}>
          {cta}
        </PanelFault>
      ) : round.submitUnchecked ? (
        <PanelFault
          code="CH-11215"
          title="Couldn’t check whether this round was already posted"
          body="Every hole is scored, but your posted rounds didn’t load, so Post round isn’t offered here yet. Try again."
          onRetry={onRetry}
          retrying={retrying}
        />
      ) : (
        <div className="ch-rd-unf__f">
          {cta}
          {sharing && (
            <button data-ctl="CTL-P011-090" type="button" className="ch-lv-sharechip" data-ch-code="CH-16631" onClick={sharing.onChange} aria-label={`Sharing: ${sharing.label}. Change who sees this round live`}>
              <span>Sharing: {sharing.label.toLowerCase()}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/* ---------- Every round against par ---------- */

export interface ChParBar {
  id: string;
  date: string;
  score: number;
  toPar: number;
  type: ChRoundType | null;
  holes: number;
  counted: boolean;
  /** The season's low: the one brass bar. */
  best?: boolean;
}

/** The most rounds the chart draws, and the most a narrow one does, so every bar keeps its score. */
export const PAR_BARS = { wide: 20, narrow: 10 } as const;

/** The season's rounds with a score to par, oldest first. `list` is newest first and `listed` counts the season's. */
export function parBars(list: readonly ChLibraryRound[], season: ChRoundsSeason, bestId?: string): ChParBar[] {
  return list
    .slice(0, season.listed ?? season.rounds)
    .filter((r): r is ChLibraryRound & { toPar: number } => r.toPar != null)
    .slice(0, PAR_BARS.wide)
    .reverse()
    .map((r) => ({ id: r.id, date: r.date, score: r.score, toPar: r.toPar, type: r.type, holes: r.holes, counted: inSeasonFigures(r), ...(r.id === bestId ? { best: true } : {}) }));
}

/** Bars grow over 280ms, the oldest first, at most 22 apart and all done by 450, 96 after the page lands (plan, section 7). */
const GROW = { ms: 280, step: 22, done: 450, start: 96 } as const;

const over = (bars: readonly ChParBar[]) => Math.max(0, ...bars.map((b) => b.toPar));
const under = (bars: readonly ChParBar[]) => Math.max(0, ...bars.map((b) => -b.toPar));

/** Whether the average's line would run through a bar's score, which stands within about 18 of the 100 the chart is tall past the bar's end. */
const crossed = (b: ChParBar, avg: number | null, span: number) => avg != null && avg < 0 === b.toPar < 0 && Math.abs(avg) >= Math.abs(b.toPar) && ((Math.abs(avg) - Math.abs(b.toPar)) * 100) / span <= 20;

/**
 * Every round of the season against par, oldest to newest (I-16): a bar under par rises from the par line, one over hangs
 * below it, a round that isn't in the average is an outline, and the score stands at the bar's end. The dashed line is the
 * season's average. With two rounds or fewer the line waits with a dot for each one to come, the next in brass.
 * CH-11803: one labelled picture; each bar has its own title for a mouse.
 */
export function ParChart({ bars, avg, slots = 9, className, none = 'no rounds yet' }: { bars: readonly ChParBar[]; avg: number | null; slots?: number; className?: string; /** What a chart with no bars says. */ none?: string }) {
  const root = useRef<HTMLDivElement>(null);
  // The rounds the page landed with grow once; one that comes later is just there.
  const landed = useRef(false);
  const few = bars.length <= 2;
  useLayoutEffect(() => {
    const first = !landed.current;
    landed.current = true;
    if (!first || chReturning() || chMotionModeNow() !== 'full') return;
    const els = Array.from(root.current?.querySelectorAll<HTMLElement>('.ch-rd-par__b') ?? []).filter((el) => typeof el.animate === 'function' && el.offsetParent !== null);
    const step = Math.min(GROW.step, (GROW.done - GROW.start - GROW.ms) / Math.max(1, els.length - 1));
    const runs = els.map((el, i) => el.animate([{ transform: 'scaleY(0)' }, { transform: 'none' }], { duration: GROW.ms, delay: GROW.start + i * step, easing: CH_EASE_IOS_CSS, fill: 'backwards' }));
    return () => runs.forEach((a) => a.cancel());
  }, []);
  const near = bars.slice(-PAR_BARS.narrow);
  const span = Math.max(1, over(bars) + under(bars));
  const vars = {
    '--ch-rd-over-w': over(bars),
    '--ch-rd-under-w': under(bars),
    '--ch-rd-over-n': over(near),
    '--ch-rd-under-n': under(near),
    '--ch-rd-span-w': span,
    '--ch-rd-span-n': Math.max(1, over(near) + under(near)),
    '--ch-rd-over-1': Math.max(1, over(bars)),
    '--ch-rd-under-1': Math.max(1, under(bars)),
  } as CSSProperties;
  const label =
    bars.length === 0
      ? `Every round against par: ${none}`
      : `Every round this season against par, oldest to newest: ${bars.map((b) => `${shortDay(b.date)} ${b.score}, ${toParWords(b.toPar)}${b.counted ? '' : ', not counted'}${b.best ? ', season best' : ''}`).join('; ')}${avg == null ? '' : `. Average ${formatToPar(avg, 1)}`}`;
  return (
    <div ref={root} className={'ch-rd-par' + (few ? ' is-few' : '') + (className ? ` ${className}` : '')} style={vars} role="img" aria-label={label}>
      <div className="ch-rd-par__in">
        <span className="ch-rd-par__k">Par</span>
        <span className="ch-rd-par__line" />
        {!few && avg != null && (
          <>
            <span className={'ch-rd-par__k is-avg' + (avg < 0 ? ' is-up' : '')} style={{ '--ch-rd-v': avg } as CSSProperties}>
              Avg
            </span>
            <span className="ch-rd-par__line is-avg" style={{ '--ch-rd-v': avg } as CSSProperties} />
          </>
        )}
        <div className="ch-rd-par__slots">
          {bars.map((b) => (
            <span
              key={b.id}
              className={'ch-rd-par__s ' + (b.toPar < 0 ? 'is-under' : b.toPar > 0 ? 'is-over' : 'is-even') + (b.counted ? '' : ' is-out') + (b.best ? ' is-best' : '') + (!few && crossed(b, avg, span) ? ' is-cut' : '')}
              style={{ '--ch-rd-v': Math.abs(b.toPar) } as CSSProperties}
              title={`${shortDay(b.date)} · ${b.score} (${formatToPar(b.toPar)}) · ${kindOf(b)}${b.counted ? '' : ' · Not counted'}${b.best ? ' · Season best' : ''}`}
            >
              <i className="ch-rd-par__b" />
              <span className="ch-rd-par__n ch-num">
                <b>{b.score}</b>
                {few && <em>{shortDay(b.date)}</em>}
              </span>
            </span>
          ))}
          {few && Array.from({ length: Math.max(0, slots - bars.length) }, (_, i) => <span key={i} className={'ch-rd-par__s is-dot' + (i === 0 ? ' is-next' : '')} />)}
        </div>
      </div>
    </div>
  );
}

/** Up to `digits` decimals, without the zeros at the end: 30.25, 33. */
export const trimmed = (v: number | null, digits: number) => (v == null ? null : formatFixed(v, digits).replace(/\.?0+$/, ''));

/** The share of fairways hit over the season's counted rounds, pooled; null when none recorded one. */
export function fairwayPct(counted: readonly ChLibraryRound[]): number | null {
  const of = counted.reduce((a, r) => a + (r.fairways?.of ?? 0), 0);
  return of > 0 ? (counted.reduce((a, r) => a + (r.fairways?.hit ?? 0), 0) / of) * 100 : null;
}

/** Fairways, Greens and Putts beside the season's average (desktop). The season's best has its own plaque under the masthead (SeasonStory.tsx). */
export function seasonFigures(season: ChRoundsSeason, fairways: number | null): Array<{ label: string; value: ReactNode }> {
  return [
    { label: 'Fairways', value: fairways == null ? <NoData /> : `${Math.round(fairways)}%` },
    { label: 'Greens', value: season.girPct == null ? <NoData /> : `${Math.round(season.girPct)}%` },
    { label: 'Putts', value: trimmed(season.putts, 2) ?? <NoData /> },
  ];
}

/* ---------- The list ---------- */

/** Whether the page last stood with a round in progress: its loading page leaves room for the panel, or doesn't. */
export const openRoundSeen = { current: true };

/** How the list last stood, by month or by course, so its loading page doesn't turn the switch as the page lands. */
export const groupSeen: { current: 'month' | 'course' } = { current: 'month' };

/** The desktop table's head. The rows say each figure's name themselves, so it is for the eye alone. */
export function RoundsTableHead({ by }: { by: 'month' | 'course' }) {
  return (
    <div className="ch-rd-cols" aria-hidden="true">
      <span>Date</span>
      <span>{by === 'course' ? 'Type' : 'Course'}</span>
      <span>Out, in</span>
      <span>Fairways</span>
      <span>Greens</span>
      <span>Putts</span>
      <span>Score</span>
    </div>
  );
}

/** How far down the band the month spark may reach, as a share of its own height: the band is a little taller than it is. */
const SPARK_ROOM = 110;

/** The least range the month spark is drawn on, in strokes to par: a stroke is a tenth of its height at most (CH-09). */
export const MONTH_SPARK_MIN_SPAN = 10;

/**
 * Each round's bar in the month spark, as shares of its height from the top, and where par sits (stats and charts audit
 * 2026-11-15, CH-09): a bar runs from the par line, up for under par and down for over, on one range that holds par and every
 * round and is at least `MONTH_SPARK_MIN_SPAN` strokes. The old bars ran from 24% to 100% across the month's own range, so a +1
 * and a +2 month drew as 100% and 24%.
 */
export function monthSparkBars(toPars: readonly number[]): { zero: number; bars: Array<{ top: number; height: number; under: boolean }> } {
  return parColumns(toPars, MONTH_SPARK_MIN_SPAN);
}

/**
 * A month's rounds as a row of small bars from a par line, oldest to newest: under par rises above the line, over par hangs below
 * it, on one range at least ten strokes wide (`monthSparkBars`, CH-09); better is up, as the season's chart above reads. A round
 * that isn't in the average is pale. Skipped for fewer than two rounds with a par to read against.
 */
export function MonthSpark({ rounds }: { rounds: ChLibraryRound[] }) {
  // Per 18 holes (A8.7): a nine-hole +2 is a +4 round, so a month of nines does not read as a month of great rounds.
  const pts = rounds
    .filter((r): r is ChLibraryRound & { toPar: number } => r.toPar != null)
    .map((r) => ({ id: r.id, toPar: r.holes > 0 ? (r.toPar * 18) / r.holes : r.toPar, counted: inSeasonFigures(r) }))
    .reverse();
  if (pts.length < 2) return null;
  const { zero, bars } = monthSparkBars(pts.map((r) => r.toPar));
  // Par runs through the middle of the band, unless a high month needs the room below it.
  const low = Math.max(zero, ...bars.map((b) => b.top + b.height));
  const shift = Math.min(50 - zero, SPARK_ROOM - low);
  return (
    <span className="ch-rd-grp__spark" style={{ '--ch-rd-shift': `${shift}%` } as CSSProperties} aria-hidden="true">
      <b style={{ top: `${zero}%` }} />
      {pts.map((r, k) => (
        <i key={r.id} className={[bars[k]!.under ? 'is-under' : r.toPar === 0 ? 'is-even' : '', r.counted ? '' : 'is-out'].filter(Boolean).join(' ') || undefined} style={{ top: `${bars[k]!.top}%`, height: `${bars[k]!.height}%` }} />
      ))}
    </span>
  );
}

/** One of a round's three figures. In the player's list the table's head names it for the eye (rounds.css), so its own name is read out. */
function Meter({ label, value, share }: { label: string; value: string; share?: number | null }) {
  return (
    <span className={'ch-rd-meter' + (share === undefined ? ' is-plain' : '')}>
      <span className="ch-rd-meter__k">{label}</span> <b className="ch-num">{value}</b>
      {share !== undefined && <span className="ch-rd-meter__t">{share != null && <i style={{ '--ch-rd-fill': Math.max(0, Math.min(1, share)) } as CSSProperties} />}</span>}
    </span>
  );
}
const ofText = (v: { hit: number; of: number } | null) => (v ? `${v.hit}/${v.of}` : NO_DATA);
const ofShare = (v: { hit: number; of: number } | null) => (v && v.of > 0 ? v.hit / v.of : null);

/**
 * One round in the list (design A): the day, the course over its kind, and the score with its plate; on desktop its
 * fairways, greens and putts between them, as a table row. CH-11801: one link (or one group) named by what it shows.
 * CH-11702: opening it is silent. CH-11601: on the desktop a round that opens its review takes the row tint on hover. What the two lines have no room for, the tees and the two nines, is read out.
 */
export function RoundRow({ r, href, onOpen, bind, season = false, event, mark, 'data-ctl': ctl }: { /** The tournament or qualifier it was played in. */ event?: ChRoundEvent; /** What sets this round apart in the list: the season's low. */ mark?: ReactNode; 'data-ctl'?: string; r: ChLibraryRound; href: string | null; /** The list the season's average is read from: a round outside it says Not counted. A course's own average counts practice too. */ season?: boolean; /** Called as the review opens (the library notes it, so the review's Back is a step back). */ onOpen?: () => void; /** The library's right-click menu (desktop). */ bind?: ContextMenuBind }) {
  // The review is fetched whole as a finger lands on the card, so it opens without its skeleton (A13).
  const press = usePressPrefetch();
  const said = [r.tee, r.inn != null ? `out ${r.out ?? NO_DATA}, in ${r.inn}` : null].filter(Boolean).join(', ');
  const body = (
    <>
      <span className="ch-rd-sc__date ch-num">{shortDay(r.date)}</span>{' '}
      <span className="ch-rd-sc__c">
        <b>{r.course}</b>{' '}
        <span className="ch-rd-sc__k">
          <span>
            <span className={event ? 'ch-rd-sc__type' : undefined}>
              {kindOf(r)}
              {event && ', '}
            </span>
            {event && (event.round == null ? event.name : `${event.name}, round\u00a0${event.round}`)}
          </span>{' '}
          {mark} {season && !inSeasonFigures(r) && <Badge>Not counted</Badge>}
        </span>
        {said && (
          <>
            {' '}
            <span className="ch-sr-only">{said}</span>
          </>
        )}
      </span>{' '}
      <span className="ch-rd-sc__nines ch-num" aria-hidden="true">
        {r.out != null && r.inn != null ? `${r.out}, ${r.inn}` : <NoData />}
      </span>
      <span className="ch-rd-sc__m">
        <Meter label="Fairways" value={ofText(r.fairways)} share={ofShare(r.fairways)} /> <Meter label="Greens" value={ofText(r.greens)} share={ofShare(r.greens)} />{' '}
        <Meter label="Putts" value={r.putts == null ? NO_DATA : String(r.putts)} />
      </span>{' '}
      <span className="ch-rd-sc__s">
        <em className="ch-num">{r.score}</em> <ScorePlate toPar={r.toPar} text={formatToPar(r.toPar)} label={r.toPar == null ? 'no score to par' : toParWords(r.toPar)} />
      </span>
    </>
  );
  const label = `${shortDay(r.date)}, ${r.course}, ${r.score}${r.toPar != null ? ` (${formatToPar(r.toPar)})` : ''}`;
  // NA-1: the press's fetch ahead and the menu's long press both start as the finger lands, so neither replaces the other.
  const ahead = press(href);
  const down = bind?.onPointerDown;
  const onPointerDown =
    down && ahead.onPointerDown
      ? (e: ReactPointerEvent<HTMLElement>) => {
          down(e);
          ahead.onPointerDown?.();
        }
      : (down ?? ahead.onPointerDown);
  return href ? (
    // Named by what it shows, in the order it is drawn (MAC-09, PMAC-07: Voice Control). The static card keeps its summary label: a group is not a control.
    <Link data-ctl={ctl ?? 'CTL-P011-093'}
      href={href}
      data-round-id={r.id}
      className="ch-rd-sc"
      {...bind}
      {...ahead}
      onPointerDown={onPointerDown}
      onClick={(e) => {
        // Silent, as navigation is (D-70, A14). A plain left click only: a new-tab click may copy this tab's storage into a tab with no history behind it.
        if (e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) onOpen?.();
      }}
    >
      {body}
    </Link>
  ) : (
    <div className="ch-rd-sc is-static" data-round-id={r.id} role="group" aria-label={label}>
      {body}
    </div>
  );
}
