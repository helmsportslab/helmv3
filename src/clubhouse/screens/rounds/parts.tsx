'use client';

import { useId, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import Link from 'next/link';
import { ArrowRight, ChevronRight, Eye, Trash2 } from 'lucide-react';
import { countsTowardAverage, type ChLibraryRound, type ChRoundsSeason, type ChRoundType, type ChTeeColor, type ChUnfinishedRound } from '../../data/rounds-shape';
import { plural } from '../../lib/plural';
import { formatFixed, formatToPar, NO_DATA } from '../../lib/format';
import { NoData } from '../../ui/NoData';
import { CH_DUR_MS, CH_EASE_IOS_CSS, CH_EASE_OUT } from '../../lib/motion';
import { useChMotionMode } from '../../lib/reduced-motion';
import { InlineNotice } from '../../ui/Notices';
import { DigitRoll } from '../../ui/DigitRoll';
import { HeroCount } from '../../ui/HeroCount';
import type { ContextMenuBind } from '../../ui/ContextMenu';
import { Icon } from '../../ui/Icon';
import { Tooltip } from '../../ui/Tooltip';

import { dateOf, TYPE_LABEL } from './labels';
import { zoneFormat } from '../../lib/zone-format';
import { parColumns } from '../../lib/chart';
import { usePressPrefetch } from '../../shell/use-prefetch-tabs';
import { Abbr } from '../../ui/Abbr';

export { dateOf, TYPE_LABEL };
// A calendar day is read in UTC (the noon-UTC convention). Each kind is built once (lib/zone-format.ts): a book of rounds labels
// every row, and a formatter per label was most of the list's first render (F-0010).
const MONTH_YEAR = { month: 'long', year: 'numeric' } as const;
const MONTH_DAY = { month: 'short', day: 'numeric' } as const;
export const monthLabel = (iso: string) => zoneFormat('en-US', 'UTC', 'month-year', MONTH_YEAR).format(dateOf(iso));
export const shortDay = (iso: string) => zoneFormat('en-US', 'UTC', 'month-day', MONTH_DAY).format(dateOf(iso));
const dow = (iso: string) => zoneFormat('en-US', 'UTC', 'weekday', { weekday: 'short' }).format(dateOf(iso));
const monthShort = (iso: string) => zoneFormat('en-US', 'UTC', 'month', { month: 'short' }).format(dateOf(iso));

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

/** The strip with no scores drawn: the hole numbers, faint (the idle card, and a card whose holes didn't load: it says nothing about what is scored). */
function GhostStrip({ holes }: { holes: number }) {
  return (
    <div className={'ch-rd-strip is-ghost' + (holes === 9 ? ' is-nine' : '')} aria-hidden="true">
      {Array.from({ length: holes }, (_, i) => (
        <span key={i}>{i + 1}</span>
      ))}
    </div>
  );
}

/** The in-progress card's hole strip: scored holes marked against par, the next hole ringed. CH-11802: hidden from screen readers; the card says it in words. */
function Strip({ holes, played, next }: { holes: number; played: ChUnfinishedRound['played']; next: number | null }) {
  const byHole = new Map(played.map((h) => [h.n, h]));
  return (
    <div className={'ch-rd-strip' + (holes === 9 ? ' is-nine' : '')} aria-hidden="true">
      {Array.from({ length: holes }, (_, i) => {
        const n = i + 1;
        const h = byHole.get(n);
        if (h) {
          const cls = h.par == null ? 'is-par' : h.score < h.par ? 'is-under' : h.score > h.par ? 'is-over' : 'is-par';
          return (
            // D15: the hole's number over its score, so "4" on hole 1 never reads as hole 4.
            <span key={n} className={cls + ' is-played'}>
              <em>{n}</em>
              {h.score}
            </span>
          );
        }
        return (
          // Unplayed holes show their number, faint, so the strip reads as the round's 18 holes.
          <span key={n} className={n === next ? 'is-next' : undefined}>
            {n}
          </span>
        );
      })}
    </div>
  );
}

/** The one round in progress (rounds-flow.jsx `rf-unf`), or the idle card when there is none. */
export function UnfinishedCard({
  round,
  error,
  todayIso,
  last,
  listFailed = false,
  continueHref,
  startHref,
  onRetry,
  retrying = false,
  onDiscard,
  menu,
  sharing,
  left = null,
}: {
  round: ChUnfinishedRound | null;
  error: boolean;
  todayIso: string;
  last: ChLibraryRound | null;
  /** The posted rounds didn't load: `last` is unknown, not "none", so the idle card says nothing about the last round. */
  listFailed?: boolean;
  continueHref: string | null;
  startHref: string | null;
  onRetry: () => void;
  /** The retry is in flight (`useRefresh().refreshing`). */
  retrying?: boolean;
  onDiscard: (r: ChUnfinishedRound) => void;
  /** The round's right-click menu handlers (ui/ContextMenu.tsx); the round in progress only. */
  menu?: ContextMenuBind;
  /** The round's live-sharing level and the sheet that changes it (P-6, CH-16631); absent until the level is known or where there is nothing to choose. */
  sharing?: { label: string; onChange: () => void };
  /** MO-4: the last unfinished round, discarded once the server said so; it leaves the card as the idle state rises. */
  left?: ChUnfinishedRound | null;
}) {
  if (error) {
    return (
      <div className="ch-rd-unf is-idle">
        <InlineNotice code="CH-11202" title="Couldn’t check for a round in progress" body="Any round you started is still saved. Try again." onRetry={onRetry} retrying={retrying} />
      </div>
    );
  }
  if (!round) {
    return (
      <IdleCard
        last={last}
        listFailed={listFailed}
        startHref={startHref}
        was={left ? <LiveBody round={left} todayIso={todayIso} continueHref={continueHref} onRetry={onRetry} retrying={retrying} onDiscard={onDiscard} still /> : null}
      />
    );
  }
  return (
    <div className="ch-rd-unf" {...menu}>
      <LiveBody round={round} todayIso={todayIso} continueHref={continueHref} onRetry={onRetry} retrying={retrying} onDiscard={onDiscard} sharing={sharing} />
    </div>
  );
}

/** The round in progress: course, tee and type, the holes so far, and Continue (or Post round) beside Discard. */
function LiveBody({
  round,
  todayIso,
  continueHref,
  onRetry,
  retrying,
  onDiscard,
  sharing,
  still = false,
}: {
  round: ChUnfinishedRound;
  todayIso: string;
  continueHref: string | null;
  onRetry: () => void;
  retrying: boolean;
  onDiscard: (r: ChUnfinishedRound) => void;
  sharing?: { label: string; onChange: () => void };
  /** MO-4's leaving copy of a discarded round: its Continue is drawn, not a link (a Link in view is prefetched). */
  still?: boolean;
}) {
  const started = round.date === todayIso ? 'Today' : shortDay(round.date);
  const thru = round.played.length;
  const cta = round.readyToSubmit ? 'Post round' : round.nextHole ? `Continue at hole ${round.nextHole}` : 'Continue';
  return (
    <>
      <div className="ch-rd-unf__top">
        <span className="ch-rd-unf__k">
          <i />
          {round.readyToSubmit ? 'Ready to post' : 'In progress'}
        </span>
        <span className="ch-rd-unf__t">{started}</span>
      </div>
      <b className="ch-rd-unf__c">{round.course}</b>
      <span className="ch-rd-unf__m">{[round.tee, round.type ? TYPE_LABEL[round.type] : null, `${round.holes} holes`].filter(Boolean).join(' · ')}</span>
      {sharing && (
        <button data-ctl="CTL-P011-090" type="button" className="ch-lv-sharechip" data-ch-code="CH-16631" onClick={sharing.onChange} aria-label={`Sharing: ${sharing.label}. Change who sees this round live`}>
          <Icon icon={Eye} size={14} />
          {sharing.label}
        </button>
      )}
      {round.holesError ? <GhostStrip holes={round.holes} /> : <Strip holes={round.holes} played={round.played} next={round.nextHole} />}
      {round.holesError && <InlineNotice code="CH-11214" title="This round’s scores didn’t load" body="The round is saved. Try again to see how far you are." onRetry={onRetry} retrying={retrying} />}
      {round.submitUnchecked && (
        <InlineNotice
          code="CH-11215"
          title="Couldn’t check whether this round was already posted"
          body="Every hole is scored, but your posted rounds didn’t load, so Post round isn’t offered here yet. Try again."
          onRetry={onRetry}
          retrying={retrying}
        />
      )}
      <div className="ch-rd-unf__f">
        <span>
          {round.holesError ? null : thru ? (
            <>
              <b className="ch-num">{formatToPar(round.toParThru)}</b> through {thru}
            </>
          ) : (
            'Set up, no holes scored yet'
          )}
        </span>
        <span className="ch-rd-unf__acts">
          <Tooltip>
            <button data-ctl="CTL-P011-091" type="button" className="ch-rd-unf__discard" data-ch-press="" onClick={() => onDiscard(round)} aria-label={`Discard the round at ${round.course}`}>
              <Icon icon={Trash2} size={14} />
            </button>
          </Tooltip>
          {continueHref &&
            (still ? (
              <span className="ch-rd-unf__cta">
                {cta}
                <Icon icon={ArrowRight} size={15} />
              </span>
            ) : (
              <Link data-ctl="CTL-P011-092" href={continueHref} className="ch-rd-unf__cta">
                {cta}
                <Icon icon={ArrowRight} size={15} />
              </Link>
            ))}
        </span>
      </div>
    </>
  );
}

/** MO-4: the idle state starts rising two thirds of the way through the leave (120 ms), so the card is never empty. */
export const UNF_ARRIVE_DELAY_MS = Math.round((CH_DUR_MS.quick * 2) / 3);
const EASE_OUT_CSS = `cubic-bezier(${CH_EASE_OUT.join(', ')})`;

/**
 * The idle card: nothing in progress, the last round posted, and New round.
 *
 * MO-4 (owner pick, 2026-12-03): `was` is the last unfinished round, once the server has deleted it (nothing is
 * optimistic). It leaves the card as 'Ready when you are' rises in the same frame. The card keeps its frame; the round's
 * content leaves as a list row does (ListPresence's remove: fades and shrinks to 0.96 over the quick beat on ease-out),
 * and the idle state rises 8 px as it fades in over the base beat on the iOS curve, from UNF_ARRIVE_DELAY_MS. Both stand
 * in one grid cell, so the card keeps the taller state's height and no height animates; the round's copy stays there,
 * hidden and inert, so the card never snaps at the end. Reduce Motion: the two crossfade over the quick beat. Animations
 * off: the idle card at once. No haptic of its own: the 'Round discarded' toast's success is the one. With no `was` the
 * idle words stand in the card as before (`.ch-rd-unf__body` is `display: contents`).
 */
function IdleCard({ last, listFailed, startHref, was }: { last: ChLibraryRound | null; listFailed: boolean; startHref: string | null; was: ReactNode }) {
  const motion = useChMotionMode();
  const [mode] = useState(motion);
  const wasRef = useRef<HTMLDivElement>(null);
  const nowRef = useRef<HTMLDivElement>(null);
  const swap = was != null;
  useLayoutEffect(() => {
    const old = wasRef.current;
    const now = nowRef.current;
    if (!swap || !old || !now) return;
    const gone = () => {
      old.style.visibility = 'hidden';
    };
    if (mode === 'off' || typeof old.animate !== 'function' || typeof now.animate !== 'function') return gone();
    const fade = mode === 'fade';
    const out = old.animate(fade ? [{ opacity: 1 }, { opacity: 0 }] : [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(0.96)' }], {
      duration: fade ? CH_DUR_MS.fade : CH_DUR_MS.quick,
      easing: EASE_OUT_CSS,
      fill: 'forwards',
    });
    now.animate(fade ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], {
      duration: fade ? CH_DUR_MS.fade : CH_DUR_MS.base,
      delay: fade ? 0 : UNF_ARRIVE_DELAY_MS,
      easing: CH_EASE_IOS_CSS,
      fill: 'backwards',
    });
    out.finished?.then(gone, () => {});
  }, [swap, mode]);
  return (
    <div className={'ch-rd-unf is-idle' + (swap ? ' is-swap' : '')} data-ch-code="CH-11304">
      {swap && (
        <div ref={wasRef} className="ch-rd-unf__layer is-was" aria-hidden="true" inert>
          {was}
        </div>
      )}
      <div ref={nowRef} className={swap ? 'ch-rd-unf__layer' : 'ch-rd-unf__body'}>
        <div className="ch-rd-unf__top">
          <span className="ch-rd-unf__k is-idle">
            <i />
            No round in progress
          </span>
        </div>
        <b className="ch-rd-unf__c">Ready when you are</b>
        <span className="ch-rd-unf__m">Start a round and track every shot. It saves as you go, so you can pick it back up here.</span>
        <GhostStrip holes={18} />
        <div className="ch-rd-unf__f">
          <span>
            {last ? (
              <>
                Last round <b>{shortDay(last.date)}</b> · {last.course}
              </>
            ) : listFailed ? null : (
              'No rounds posted yet'
            )}
          </span>
          {startHref && (
            // CH-11703: Start a round, Continue and Post round are primary taps (light).
            <Link data-ctl="CTL-P011-089" href={startHref} className="ch-rd-unf__cta">
              New round
              <Icon icon={ArrowRight} size={15} />
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Strokes against par for each round, oldest to newest, against the dashed average (rounds-flow.jsx `Ribbon`). Better is up, the one
 * scoring-axis convention (stats visuals Q1): a round under par rises above the par line, one over par hangs below it, and the ticks keep
 * their real values (+2 below Par, −1 above). CH-11803: one labelled
 * image; each bar has a title. Move across it (or touch it) and the round reads out on a card. The bars are drawn in place at first paint (Q-139: no
 * first-paint draw-ins); a bar glides only when its round changes.
 */
export function Ribbon({ rounds, avg, compact = false }: { rounds: ChRoundsSeason['ribbon']; avg: number; compact?: boolean }) {
  const id = useId();
  const [hover, setHover] = useState<string | null>(null);
  // The card keeps the last round it read while it fades out, so it never empties before it is gone.
  const [last, setLast] = useState<string | null>(null);
  const maxOver = Math.max(1, ...rounds.map((x) => x.toPar));
  const maxUnder = Math.max(0, ...rounds.map((x) => -x.toPar));
  // The phone draws a narrower canvas, so its labels render at a readable size.
  const W = compact ? 380 : 640,
    L = 40,
    // Room for the season chip's words at the line's end.
    R = compact ? 92 : 126,
    u = Math.min(20, 160 / (maxOver + maxUnder)),
    top = 20;
  // Better is up: under par above the line, over par below it. The space under the deepest bar holds its score and the date.
  const base = top + maxUnder * u;
  const H = base + maxOver * u + 58;
  const bw = (W - L - R) / Math.max(rounds.length, 1);
  const y = (d: number) => base + d * u;
  const step = maxOver + maxUnder > 12 ? 2 : 1;
  const ticks: number[] = [];
  for (let v = -maxUnder; v <= maxOver; v++) if (v % step === 0) ticks.push(v);
  const cxOf = (i: number) => L + bw * i + bw / 2;
  const shown = rounds.find((x) => x.id === (hover ?? last)) ?? null;
  const shownAt = shown ? rounds.indexOf(shown) : 0;
  return (
    <div className="ch-rd-rib-w">
      <svg viewBox={`0 0 ${W} ${H}`} className="ch-rd-rib" role="img" aria-label={`Strokes over par for your last ${rounds.length} rounds, oldest to newest; season average ${formatToPar(avg, 1)}`} onPointerLeave={() => setHover(null)}>
        <defs>
          {/* Each fill starts (its a stop) at the par line: an under-par bar rises from it, an over-par bar hangs from it. */}
          <linearGradient id={`${id}-u`} x1="0" y1="1" x2="0" y2="0">
            <stop offset="0" stopColor="var(--ch-rd-under-a)" />
            <stop offset="1" stopColor="var(--ch-rd-under-b)" />
          </linearGradient>
          <linearGradient id={`${id}-o`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--ch-rd-over-a)" />
            <stop offset="1" stopColor="var(--ch-rd-over-b)" />
          </linearGradient>
        </defs>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} className={v === 0 ? 'is-par' : undefined} />
            <text x={L - 8} y={y(v) + 4} textAnchor="end" className={'ch-rd-rib__t ch-num' + (v === 0 ? ' is-par' : '')}>
              {v === 0 ? 'Par' : formatToPar(v)}
            </text>
          </g>
        ))}
        <line x1={L} x2={W - R} y1={y(avg)} y2={y(avg)} className="ch-rd-rib__avg" />
        <g transform={`translate(${W - R + 8},${y(avg)})`}>
          <rect x="0" y="-11" width={compact ? 82 : 116} height="22" rx="11" className="ch-rd-rib__chip" />
          <text x={compact ? 41 : 58} y="4.5" textAnchor="middle" className="ch-rd-rib__t ch-num is-avg">
            {compact ? 'Season' : 'Season avg'} {formatToPar(avg, 1)}
          </text>
        </g>
        {rounds.map((x, i) => {
          const d = x.toPar;
          const cx = cxOf(i);
          const h = Math.max(3, Math.abs(d) * u);
          const y0 = d > 0 ? base : base - h;
          // D3: one scoring language, the gain under par as everywhere else; a qualifier is a gilt outline on any bar.
          const cls = (d < 0 ? 'is-under' : d === 0 ? 'is-even' : 'is-over') + (x.type === 'qualifier' ? ' is-q' : '');
          return (
            <g
              key={x.id}
              className={'ch-rd-rib__g' + (hover === x.id ? ' is-hot' : hover ? ' is-dim' : '')}
              style={{ '--ch-i': i } as CSSProperties}
              onPointerEnter={() => {
                setHover(x.id);
                setLast(x.id);
              }}
            >
              <title>{`${shortDay(x.date)} · ${x.score} (${formatToPar(d)})${x.type ? ` · ${TYPE_LABEL[x.type]}` : ''}`}</title>
              <rect x={cx - bw / 2} y={0} width={bw} height={H} className="ch-rd-rib__hit" />
              <rect
                x={cx - bw * 0.26}
                y={d === 0 ? base - 1.5 : y0}
                width={bw * 0.52}
                height={d === 0 ? 3 : h}
                rx="4"
                className={cls + ' ch-rd-rib__bar' + (d > 0 ? ' is-down' : '')}
                style={d < 0 ? { fill: `url(#${id}-u)` } : d > 0 ? { fill: `url(#${id}-o)` } : undefined}
              />
              {/* The score sits at the bar's far end: above a bar that rises, below one that hangs. */}
              <text x={cx} y={d > 0 ? base + h + 15 : base - (d < 0 ? h : 0) - 7} textAnchor="middle" className={'ch-rd-rib__v' + (d < 0 ? ' is-under' : '')}>
                {x.score}
              </text>
              {/* A day is labelled once, under the first of its rounds: "2 Aug 2 Aug 2 Aug" said nothing (F-57). */}
              {(i === 0 || rounds[i - 1]!.date.slice(0, 10) !== x.date.slice(0, 10)) && (
                <>
                  <text x={cx} y={H - 18} textAnchor="middle" className="ch-rd-rib__d ch-num">
                    {dateOf(x.date).getUTCDate()}
                  </text>
                  <text x={cx} y={H - 5} textAnchor="middle" className="ch-rd-rib__t">
                    {monthShort(x.date)}
                  </text>
                </>
              )}
            </g>
          );
        })}
      </svg>
      {shown && (
        <div className="ch-rd-rib__tipx" style={{ '--ch-rd-x': (cxOf(shownAt) / W) * 100 } as CSSProperties} role="presentation" aria-hidden={hover ? undefined : true}>
          <div className={'ch-rd-rib__tip' + (hover ? ' is-on' : '')}>
            <b>
              {shortDay(shown.date)}
              {shown.type ? ` · ${TYPE_LABEL[shown.type]}` : ''}
            </b>
            <span className="ch-num">
              {shown.score} · {formatToPar(shown.toPar)}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

/** Season scoring (rounds-flow.jsx `rf-season`): average, best, putts and greens, then the ribbon. */
/** Rounds on the phone's ribbon: the last ten, so each bar and label stays readable. */
export const PHONE_RIBBON = 10;

/** The putts bars' full length: a little past two-putting every green, per 18 holes. */
export const PUTTS_SCALE = 40;

/**
 * A putts bar's share of its track: the putts themselves per 18 holes, on `PUTTS_SCALE` (stats and charts audit 2026-11-15, CH-14).
 * The season bar and each round's meter read the same way, longer for more putts, an amount with no good or bad in its length;
 * a round's meter once ran the other way, longer for fewer.
 */
export function puttsShare(putts: number, holes = 18): number {
  const per18 = holes > 0 ? (putts * 18) / holes : putts;
  return Math.max(0, Math.min(1, per18 / PUTTS_SCALE));
}

/**
 * The season's three figures, each drawn, not just stated (owner, 2026-10-06: "random numbers with not great labeling
 * mean little without visuals"). Each has a visual and a reference that needs no invented benchmark:
 *   Best: every season round as a dot on its scoring range, the best lit green, the average ticked.
 *   Putts: a bar against 36, two putts on every green (golf's own baseline), with how far under or over it is.
 *   GIR: the 18 greens of a round, as many lit as the season's greens per 18.
 * dt then the value dd stays first in each pair (the season test reads label, then value).
 * On the phone each caption is one short line ("Aug 18", "5.1 under 36", "11.1 of 18"): a third of 390px has no room
 * for the desk's sentence, which wrapped into two- and three-line stubs of different heights.
 */
function SeasonFigures({ season, phone = false }: { season: ChRoundsSeason; phone?: boolean }) {
  // The whole season, as Best reads it; the ribbon holds the newest twenty (RND-C20).
  const played = season.scores ?? season.ribbon;
  const scores = played.map((x) => x.score);
  const lo = scores.length ? Math.min(...scores) : null;
  const hi = scores.length ? Math.max(...scores) : null;
  const pos = (v: number) => (lo == null || hi == null || hi === lo ? 50 : ((v - lo) / (hi - lo)) * 100);
  const putts = season.putts;
  const twoPutt = 36;
  const lit = season.girPer18 == null ? 0 : Math.round(season.girPer18);
  return (
    <dl className="ch-rd-season__f">
      <div className="ch-rd-fig">
        <dt>Best</dt>
        <dd className="ch-num ch-rd-fig__v">{season.best ? String(season.best.score) : <NoData />}</dd>
        {lo != null && hi != null && hi > lo && (
          <dd className="ch-rd-fig__viz" aria-hidden="true">
            <span className="ch-rd-range">
              {played.map((x) => (
                <i key={x.id} className={x.score === lo ? 'is-best' : undefined} style={{ left: `${pos(x.score)}%` }} />
              ))}
              {season.avg != null && <b style={{ left: `${pos(season.avg)}%` }} />}
            </span>
            <span className="ch-rd-range__ends">
              <span className="ch-num">{lo}</span>
              <span className="ch-num">{hi}</span>
            </span>
          </dd>
        )}
        <dd className="ch-rd-fig__m ch-num">{!season.best ? (
            ''
          ) : phone ? (
            shortDay(season.best.date)
          ) : (
            // D16: the whole course name, cut by the column's ellipsis rather than at its first word. It keeps its words
            // on one line (rounds.css) and the separator ends that line, so a wrapped date never starts with "·".
            <>
              <span className="ch-rd-fig__course">{season.best.course}</span>&nbsp;· {shortDay(season.best.date)}
            </>
          )}</dd>
      </div>
      <div className="ch-rd-fig">
        <dt>Putts</dt>
        <dd className="ch-num ch-rd-fig__v">{formatFixed(putts, 1)}</dd>
        {putts != null && (
          <dd className="ch-rd-fig__viz" aria-hidden="true">
            <span className="ch-rd-putts">
              <i style={{ '--ch-rd-fill': puttsShare(putts) } as CSSProperties} />
              <b style={{ left: `${(twoPutt / PUTTS_SCALE) * 100}%` }} />
            </span>
          </dd>
        )}
        {/* "two-putting" never breaks at its hyphen on the phone (overnight polish, 2026-10-15); a plain hyphen in a
            no-wrap span, because the font has no non-breaking hyphen (A23). */}
        <dd className="ch-rd-fig__m ch-num">
          {putts == null ? (
            'a round'
          ) : phone ? (
            // Against the same 36 the bar's tick marks.
            `${formatFixed(Math.abs(twoPutt - putts), 1)} ${putts <= twoPutt ? 'under' : 'over'} ${twoPutt}`
          ) : (
            <>
              a round · {formatFixed(Math.abs(twoPutt - putts), 1)} {putts <= twoPutt ? 'under' : 'over'} <span className="ch-nowrap">two-putting</span>
            </>
          )}
        </dd>
      </div>
      <div className="ch-rd-fig">
        <dt><Abbr k="GIR" /></dt>
        <dd className="ch-num ch-rd-fig__v">{season.girPct == null ? <NoData /> : `${Math.round(season.girPct)}%`}</dd>
        {season.girPer18 != null && (
          <dd className="ch-rd-fig__viz" aria-hidden="true">
            <span className="ch-rd-greens">
              {Array.from({ length: 18 }, (_, i) => (
                <i key={i} className={i < lit ? 'is-hit' : undefined} />
              ))}
            </span>
          </dd>
        )}
        <dd className="ch-rd-fig__m ch-num">{season.girPer18 == null ? '' : `${formatFixed(season.girPer18, 1)} of 18${phone ? '' : ' a round'}`}</dd>
      </div>
    </dl>
  );
}

/**
 * `seenKey` (MO-3, owner pick 2026-12-03): the season's scoring average and its score to par are named figures, so on the
 * first view after a counted round they roll their changed digits from what this device last showed (DigitRoll,
 * persisted per person), `rollDelay` after the page lands (once the new round has risen into its month). A round that
 * doesn't count changes neither figure, so nothing here moves for it. Without a key the figures are drawn still.
 */
export function SeasonCard({ season, phone = false, seenKey, rollDelay = 0 }: { season: ChRoundsSeason; phone?: boolean; seenKey?: string; rollDelay?: number }) {
  if (!season.rounds) {
    return (
      <section className="ch-rd-season is-empty" aria-labelledby="ch-rd-season-k" data-ch-code="CH-11302">
        <span className="ch-rd-k" id="ch-rd-season-k">
          Season scoring
        </span>
        {/* "18-hole" never breaks at its hyphen: a plain hyphen in a no-wrap span, because the font has no U+2011 (A23). */}
        <b className="ch-rd-season__none">Your season starts with your first <span className="ch-nowrap">18-hole</span> round</b>
        <span className="ch-rd-season__nonebody">Scoring average, best round, putts and greens fill in here from 18-hole rounds posted since August 1.</span>
      </section>
    );
  }
  return (
    <section className="ch-rd-season" aria-labelledby="ch-rd-season-k">
      <div className="ch-rd-season__h">
        <div>
          <span className="ch-rd-k" id="ch-rd-season-k">
            Season scoring
          </span>
          <div className="ch-rd-season__big">
            <b className="ch-num">{seenKey ? <DigitRoll value={formatFixed(season.avg, 1)} point persistKey={`${seenKey}:avg`} delay={rollDelay} countIn="rounds" /> : <HeroCount value={formatFixed(season.avg, 1)} point screen="rounds" />}</b>
            <em>
              avg · {seenKey ? <DigitRoll value={formatToPar(season.toPar, 1)} persistKey={`${seenKey}:to-par`} delay={rollDelay} countIn="rounds" /> : <HeroCount value={formatToPar(season.toPar, 1)} screen="rounds" />} to par
            </em>
          </div>
          {season.listed != null && season.listed > season.rounds && (
            <span className="ch-rd-season__of ch-num">
              {season.rounds} of {plural(season.listed, 'round')} {season.rounds === 1 ? 'counts' : 'count'}
            </span>
          )}
        </div>
        <SeasonFigures season={season} phone={phone} />
      </div>
      {season.ribbon.length >= 2 && season.toPar != null && <SeasonStage ribbon={season.ribbon} avg={season.toPar} phone={phone} />}
    </section>
  );
}

/**
 * The season's every-round chart on its stage: the title and what the colours mean on one line above the bars. On the desktop the
 * stage is the deep green the round review's pictures sit on; on the phone it stays flat on the page (one green card there).
 * The bars rise from the par line the first time the stage is scrolled into view, and not again.
 */
function SeasonStage({ ribbon, avg, phone }: { ribbon: ChRoundsSeason['ribbon']; avg: number; phone: boolean }) {
  const under = ribbon.some((x) => x.toPar < 0);
  const q = ribbon.some((x) => x.type === 'qualifier');
  return (
    <div className="ch-rd-stage">
      <div className="ch-rd-stage__h">
        <div className="ch-rd-season__ch">
          <b>Every round vs par</b>
          <span>↑ Lower is better · above the line is under par, below it over · the number at the bar’s end is your score</span>
        </div>
        <div className="ch-rd-season__lg">
          {under && (
            <span>
              <i className="is-under" />
              Under par
            </span>
          )}
          <span>
            <i className="is-over" />
            Over par
          </span>
          {ribbon.some((x) => x.toPar === 0) && (
            <span>
              <i className="is-even" />
              Even
            </span>
          )}
          {q && (
            <span>
              <i className="is-q" />
              Qualifier
            </span>
          )}
        </div>
      </div>
      <Ribbon rounds={phone ? ribbon.slice(-PHONE_RIBBON) : ribbon} avg={avg} compact={phone} />
    </div>
  );
}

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
 * it, on one range at least ten strokes wide (`monthSparkBars`, CH-09), in the under-par tone above the line; better is up, as the season ribbon
 * above reads (stats visuals Q1). Skipped for fewer than two rounds with a par to read against.
 */
export function MonthSpark({ rounds }: { rounds: ChLibraryRound[] }) {
  // Per 18 holes (A8.7): a nine-hole +2 is a +4 round, so a month of nines does not read as a month of great rounds.
  const pts = rounds
    .filter((r): r is ChLibraryRound & { toPar: number } => r.toPar != null)
    .map((r) => ({ id: r.id, toPar: r.holes > 0 ? (r.toPar * 18) / r.holes : r.toPar }))
    .reverse();
  if (pts.length < 2) return null;
  const { zero, bars } = monthSparkBars(pts.map((r) => r.toPar));
  return (
    <span className="ch-rd-grp__spark" aria-hidden="true">
      <b style={{ top: `${zero}%` }} />
      {pts.map((r, k) => (
        <i key={r.id} className={bars[k]!.under ? 'is-under' : undefined} style={{ top: `${bars[k]!.top}%`, height: `${bars[k]!.height}%` }} />
      ))}
    </span>
  );
}

function Meter({ label, value, pct, muted }: { label: string; value: string; pct: number | null; muted?: boolean }) {
  return (
    <span className="ch-rd-meter">
      <em>{label}</em>{' '}
      <span className={'ch-rd-meter__t' + (muted ? ' is-p' : '')}>{pct != null && <i style={{ '--ch-rd-fill': Math.max(0, Math.min(100, pct)) / 100 } as CSSProperties} />}</span>
      <b className="ch-num">{value}</b>
    </span>
  );
}

/**
 * One round in the book (rounds-flow.jsx `rf-sc`): date, course and tee, Out · In · Tot, the three meters, to par.
 * CH-11801: one link (or one group) named for the round. CH-11702: opening it is a selection tap. CH-11601: on the
 * desktop Ledger a round that opens its review takes the row tint on hover (quick) and a deeper one on press, no lift.
 */
export function RoundRow({ r, href, onOpen, bind, 'data-ctl': ctl }: { 'data-ctl'?: string; r: ChLibraryRound; href: string | null; /** Called as the review opens (the library notes it, so the review's Back is a step back). */ onOpen?: () => void; /** The library's right-click menu (desktop). */ bind?: ContextMenuBind }) {
  // The review is fetched whole as a finger lands on the card, so it opens without its skeleton (A13).
  const press = usePressPrefetch();
  const under = r.toPar != null && r.toPar < 0;
  const body = (
    <>
      <span className="ch-rd-sc__date">
        <b className="ch-num">{dateOf(r.date).getUTCDate()}</b>{' '}
        <em>{dow(r.date)}</em>{' '}
        {/* The month is the section's heading on screen; a screen reader hears it with the day. */}
        <span className="ch-sr-only">{monthShort(r.date)}</span>
      </span>{' '}
      <span className="ch-rd-sc__c">
        <b>{r.course}</b>{' '}
        <span>
          <TeeSwatch color={r.teeColor} />
          {r.tee ?? `${r.holes} holes`}{' '}
          {r.tee && r.holes === 9 && <span className="ch-rd-pill is-nine">9 holes</span>}{' '}
          <TypePill type={r.type} />{' '}
          {!r.countable ? <span className="ch-rd-pill is-nc">Not counted</span> : !countsTowardAverage(r) && <span className="ch-rd-pill is-nc">Not in average</span>}
        </span>
      </span>{' '}
      <span role="group" className="ch-rd-sc__grid" aria-label={r.inn != null ? `Out ${r.out ?? NO_DATA}, in ${r.inn}, total ${r.score}` : `${r.holes} holes, total ${r.score}`}>
        {r.holes === 18 ? (
          <>
            <span>
              <em>Out</em>{' '}
              <b className="ch-num">{r.out ?? <NoData />}</b>
            </span>{' '}
            <span>
              <em>In</em>{' '}
              <b className="ch-num">{r.inn ?? <NoData />}</b>
            </span>
          </>
        ) : (
          <span>
            <em>Holes</em>{' '}
            <b className="ch-num">{r.holes}</b>
          </span>
        )}{' '}
        <span className="is-tot">
          <em>Tot</em>{' '}
          <b className="ch-num">{r.score}</b>
        </span>
      </span>{' '}
      <span className="ch-rd-sc__m">
        <Meter label="Fairways" value={r.fairways ? `${r.fairways.hit}/${r.fairways.of}` : NO_DATA} pct={r.fairways ? (r.fairways.hit / r.fairways.of) * 100 : null} />{' '}
        <Meter label="Greens" value={r.greens ? `${r.greens.hit}/${r.greens.of}` : NO_DATA} pct={r.greens ? (r.greens.hit / r.greens.of) * 100 : null} />{' '}
        {/* More putts fills more, per 18 on PUTTS_SCALE, the season bar's way (CH-14). */}
        <Meter label="Putts" value={r.putts == null ? NO_DATA : String(r.putts)} pct={r.putts == null ? null : puttsShare(r.putts, r.holes) * 100} muted />
      </span>{' '}
      <span className={'ch-rd-sc__s' + (under ? ' is-under' : '')}>
        <b className="ch-num">{formatToPar(r.toPar)}</b>{' '}
        <em className="ch-num">{r.score}</em>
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
    // Named by what it shows, in the order it is drawn (MAC-09, PMAC-07: Voice Control); its score grid reads "Out 38, in 37,
    // total 75". The static card keeps its summary label: a group is not a control.
    <Link data-ctl={ctl ?? 'CTL-P011-093'}
      href={href}
      data-round-id={r.id}
      className={'ch-rd-sc' + (under ? ' is-under' : '')}
      {...bind}
      {...ahead}
      onPointerDown={onPointerDown}
      onClick={(e) => {
        // Silent, as navigation is (D-70, A14). A plain left click only: a new-tab click may copy this tab's storage into a tab with no history behind it.
        if (e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) onOpen?.();
      }}
    >
      {body}
      {/* L-057: on the phone a row that opens says so, as the coach's rows do; the desk row's hover tint says it there. */}
      <Icon icon={ChevronRight} size={16} className="ch-rd-sc__go" />
    </Link>
  ) : (
    <div className={'ch-rd-sc is-static' + (under ? ' is-under' : '')} data-round-id={r.id} role="group" aria-label={label}>
      {body}
    </div>
  );
}
