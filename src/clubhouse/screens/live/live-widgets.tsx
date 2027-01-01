'use client';

import { ChevronLeft, ChevronRight, CircleCheck, ClipboardCheck, Clock, Eye, Flag, Hourglass, ListChecks, TrendingDown, TrendingUp, Trophy, WifiOff, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { LIVE_COPY } from '../../live/copy';
import { boardSummary, courseNow, holeScores, lastScores, qualifiersNow, worthALook, type CourseNow, type LookReason } from '../../live/insights';
import { nextHole, toParText, toParWords, type LiveLane } from '../../live/model';
import { formatClock } from '../../lib/dates';
import { formatSigned } from '../../lib/format';
import { firstName } from '../../lib/names';
import { plural } from '../../lib/plural';
import { useChClockText } from '../../lib/use-clock';
import { useHydrated } from '../../lib/use-hydrated';
import { rebuiltHref } from '../../shell/nav';
import { StatFigure } from '../../ui/Brass';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { Modal } from '../../ui/Modal';
import { ScoreMark } from '../../ui/ScoreMark';
import { Tile, TileLoading } from '../../ui/Tile';
import type { LiveViewState } from './use-live-view';

/**
 * What stands beside the board (docs/clubhouse/live-rounds/CHANGES.md, 1 Jan 2027): who to go and see, what was just posted, how the
 * course is playing and who leads the qualifier. Each reads the same lanes as the board (`live/insights.ts`) and each row opens
 * the round, the hole or the qualifier it speaks of.
 */

/** Times of day are the reader's own, which the server can't know: nothing is drawn for one until the page is running. */
function useClock(): (at: number | string) => string | null {
  const text = useChClockText();
  const on = useHydrated();
  return (at) => (on ? text(formatClock(at)) : null);
}

/** The signed figure of an average: "+0.8", "−0.3", "E". */
const avgText = (avg: number): string => (Math.abs(avg) < 0.05 ? 'E' : formatSigned(avg));

/** The board's own line (CH-16623): the players on it together, and when the last card should be in. */
export function BoardLine({ lanes, now, others }: { lanes: readonly LiveLane[]; now: number | null; others: number }) {
  const clock = useClock();
  const s = useMemo(() => boardSummary(lanes, now ?? 0, others), [lanes, now, others]);
  if (!s) return null;
  const at = now != null && s.lastIn != null ? clock(Math.round(s.lastIn / 300_000) * 300_000) : null;
  const copy = LIVE_COPY.boardLine;
  return (
    <div className="ch-lv-bline" data-ch-code="CH-16623">
      <StatFigure label={copy.together} value={toParText(s.toPar)} />
      <StatFigure label={copy.birdies(s.birdies)} value={s.birdies} />
      {at && <StatFigure label={copy.lastIn} value={at} />}
    </div>
  );
}

const LOOK_ICON: Record<LookReason['kind'], LucideIcon> = { dropping: TrendingDown, slow: Hourglass, quiet: WifiOff, unposted: ClipboardCheck, run: TrendingUp };
const LOOKS = 4;

/** Who to go and see next (CH-16624): a reason each, the most pressing first. */
export function WorthALook({ v }: { v: LiveViewState }) {
  const rows = useMemo(() => (v.now == null ? [] : worthALook(v.listed, v.now)), [v.listed, v.now]);
  const hydrated = useHydrated();
  if (!v.everyone.length && !rows.length) return null;
  // No reason can be read before the page knows the time, and "nobody needs you" would be a guess.
  if (v.now == null) return <TileLoading title={LIVE_COPY.lookTitle} icon={Eye} rank="rim" flush list className="ch-lv-w" rows={3} lead trail />;
  const shown = rows.slice(0, LOOKS);
  return (
    <Tile title={LIVE_COPY.lookTitle} icon={Eye} rank="rim" flush list code="CH-16624" className="ch-lv-w">
      {shown.length ? (
        <ul className="ch-lv-wl">
          {shown.map((r) => (
            <li key={r.lane.roundId}>
              <button data-ctl="CTL-P011-280" type="button" className="ch-lv-wrow" onClick={() => v.select(r.lane.roundId)}>
                <span className="ch-lv-wrow__score" aria-hidden="true">
                  <Icon icon={LOOK_ICON[r.kind]} size={18} />
                </span>
                <span className="ch-lv-wrow__t">
                  <b>{r.lane.name || 'Player'}</b>
                  <span>{r.kind === 'quiet' && !hydrated ? '' : LIVE_COPY.lookReason(r, v.hours)}</span>
                </span>
                <span className={'ch-lv-wrow__par ch-num' + ((r.lane.toPar ?? 0) < 0 ? ' is-under' : '')}>
                  <span aria-hidden="true">{toParText(r.lane.toPar)}</span>
                  <span className="ch-sr-only">{toParWords(r.lane.toPar)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="ch-lv-calm" data-ch-code="CH-16625">
          <span className="ch-lv-wrow__score" aria-hidden="true">
            <Icon icon={CircleCheck} size={18} />
          </span>
          <p>
            <b>{LIVE_COPY.lookNone}</b>
            <span>{LIVE_COPY.lookNoneBody}</span>
          </p>
        </div>
      )}
    </Tile>
  );
}

/** The newest holes posted (CH-16626). Left out when no hole says when it came in. */
export function LastScores({ v, rows: limit }: { v: LiveViewState; rows: number }) {
  const clock = useClock();
  const rows = useMemo(() => lastScores(v.listed, limit), [v.listed, limit]);
  // What was here when the page opened is at rest; a score that arrives after it fades in.
  const seen = useRef<Set<string> | null>(null);
  const known = seen.current;
  useEffect(() => {
    seen.current = new Set([...(seen.current ?? []), ...rows.map((r) => r.id)]);
  }, [rows]);
  if (!rows.length) return null;
  return (
    <Tile title={LIVE_COPY.lastTitle} icon={Clock} flush list code="CH-16626" className="ch-lv-w">
      <ol className="ch-lv-wl">
        {rows.map((r) => (
          <li key={r.id} data-new={known && !known.has(r.id) ? '' : undefined}>
            <button data-ctl="CTL-P011-281" type="button" className="ch-lv-wrow" onClick={() => v.select(r.lane.roundId)}>
              <span className="ch-lv-wrow__score" aria-hidden="true">
                {r.batch > 1 ? <Icon icon={ListChecks} size={18} /> : <ScoreMark score={r.score} par={r.par} hidden />}
              </span>
              <span className="ch-lv-wrow__t">
                <b>{r.lane.name || 'Player'}</b>
                <span>{r.batch > 1 ? LIVE_COPY.lastBatch(r.batch, r.hole, toParText(r.toPar)) : LIVE_COPY.lastLine(r.hole, r.score, r.par, toParText(r.toPar))}</span>
              </span>
              <time className="ch-lv-wrow__at ch-num" dateTime={r.at}>
                {clock(r.at)}
              </time>
            </button>
          </li>
        ))}
      </ol>
    </Tile>
  );
}

/** A whole foursome is drawn on its hole; a fuller hole draws three and counts the rest. */
const TOKENS = 4;

/**
 * The course most of them are on (CH-16627): who stands on which hole, over each hole's average against par today. Up is over
 * par, on an axis that says so. The drawing is hidden from VoiceOver, which reads one line a hole.
 */
export function CourseNowTile({ v }: { v: LiveViewState }) {
  const c = useMemo(() => courseNow(v.listed), [v.listed]);
  const [open, setOpen] = useState<number | null>(null);
  const { setPopup } = v;
  useEffect(() => {
    setPopup(open != null);
    return () => setPopup(false);
  }, [open, setPopup]);
  if (!c || !v.everyone.length) return null;
  const rated = c.holes.some((h) => h.avg != null);
  const picks = (['hardest', 'easiest'] as const).flatMap((k) => (c[k] ? [{ k, hole: c[k] }] : []));
  return (
    <Tile title={LIVE_COPY.courseTitle} icon={Flag} meta={c.name ?? undefined} code="CH-16627" className="ch-lv-w ch-lv-course">
      {rated && <p className="ch-lv-note ch-lv-cp__cap">{LIVE_COPY.courseKey}</p>}
      <CoursePicture c={c} rated={rated} />
      {!rated && c.lanes.length > 1 && <p className="ch-lv-note">{LIVE_COPY.courseWait}</p>}
      {picks.length > 0 && (
        <ul className="ch-lv-picks">
          {picks.map(({ k, hole }) => (
            <li key={k}>
              <button data-ctl="CTL-P011-282" type="button" className="ch-lv-pick" onClick={() => setOpen(hole.n)}>
                <span className="ch-lv-pick__n ch-num" data-kind={k} aria-hidden="true">
                  {hole.n}
                </span>
                <span className="ch-lv-wrow__t">
                  <b>{LIVE_COPY.courseHole(k, hole.n)}</b>
                  <span className="ch-num">{LIVE_COPY.courseAvg(avgText(hole.avg), hole.played)}</span>
                </span>
                <Icon icon={ChevronRight} size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {c.elsewhere.length > 0 && (
        <p className="ch-lv-note ch-lv-else">{c.elsewhere.map((l) => LIVE_COPY.courseElse(firstName(l.name) || 'A player', nextHole(l)?.hole ?? null, l.courseName)).join(' ')}</p>
      )}
      <HoleSheet c={c} n={open} onHole={setOpen} onPlayer={(l) => v.select(l.roundId)} />
    </Tile>
  );
}

/** The letters on each player's token: their initials, or the start of the first name where two would read the same. */
export function tokenLetters(lanes: readonly LiveLane[]): Map<string, string> {
  const short = (l: LiveLane) => l.initials.slice(0, 2);
  return new Map(lanes.map((l) => [l.roundId, lanes.some((o) => o.playerId !== l.playerId && short(o) === short(l)) ? l.name.slice(0, 2) || short(l) : short(l)]));
}

function CoursePicture({ c, rated }: { c: CourseNow; rated: boolean }) {
  const at = new Map<number, LiveLane[]>();
  for (const l of c.lanes) {
    const n = nextHole(l)?.hole;
    if (n != null) at.set(n, [...(at.get(n) ?? []), l]);
  }
  const letters = tokenLetters(c.lanes);
  // A half shot is the axis until a hole averages more: a day's averages sit close to par.
  const most = Math.max(0, ...c.holes.map((h) => Math.abs(h.avg ?? 0)));
  const top = most <= 0.5 ? 0.5 : Math.ceil(most);
  const nines = c.holes.length > 9 ? [c.holes.slice(0, 9), c.holes.slice(9)] : [c.holes];
  const stack = Math.max(1, ...[...at.values()].map((ls) => Math.min(ls.length, TOKENS)));
  return (
    <div className="ch-lv-cp" style={{ '--ch-lv-stack': stack } as CSSProperties} role="group" aria-label={LIVE_COPY.everyone} data-ch-code="CH-16618">
      <ul className="ch-sr-only">
        {c.holes.map((h) => {
          const here = (at.get(h.n) ?? []).map((l) => l.name || 'Player');
          if (!here.length && h.avg == null) return null;
          return <li key={h.n}>{`Hole ${h.n}: ${[here.length ? here.join(', ') : null, h.avg != null ? `${avgText(h.avg)} on average` : null].filter(Boolean).join('. ')}`}</li>;
        })}
      </ul>
      {nines.map((nine) => (
        <div key={nine[0]!.n} className="ch-lv-cp__nine" data-bars={rated ? '' : undefined} aria-hidden="true">
          {rated && (
            <span className="ch-lv-cp__axis ch-num">
              <i>+{top}</i>
              <i>Par</i>
              <i>−{top}</i>
            </span>
          )}
          {nine.map((h) => {
            const here = at.get(h.n) ?? [];
            const drawn = here.length > TOKENS ? here.slice(0, TOKENS - 1) : here;
            return (
              <span key={h.n} className="ch-lv-cp__hole" data-here={here.length ? '' : undefined}>
                <span className="ch-lv-cp__who">
                  {drawn.map((l) => (
                    <span key={l.roundId} className="ch-lv-ribbon__token" title={l.name}>
                      {letters.get(l.roundId)}
                    </span>
                  ))}
                  {here.length > drawn.length && (
                    <span className="ch-lv-ribbon__token" data-more="" title={here.slice(drawn.length).map((l) => l.name).join(', ')}>
                      +{here.length - drawn.length}
                    </span>
                  )}
                </span>
                <span className="ch-lv-cp__n ch-num">{h.n}</span>
                {rated && (
                  <span className="ch-lv-cp__bar" data-side={h.avg == null ? undefined : h.avg > 0 ? 'over' : h.avg < 0 ? 'under' : 'par'}>
                    {h.avg != null && h.avg !== 0 && <i style={{ '--ch-lv-h': Math.abs(h.avg) / top } as CSSProperties} />}
                    {h.avg === 0 && <i />}
                  </span>
                )}
              </span>
            );
          })}
        </div>
      ))}
    </div>
  );
}

/** Everyone's score on one hole (CH-16628), a hole at a time. */
function HoleSheet({ c, n, onHole, onPlayer }: { c: CourseNow; n: number | null; onHole: (n: number | null) => void; onPlayer: (l: LiveLane) => void }) {
  const at = c.holes.findIndex((h) => h.n === n);
  // The sheet keeps its last hole while it closes.
  const [kept, setKept] = useState(c.holes[0]!.n);
  if (at >= 0 && n !== kept) setKept(n!);
  const hole = c.holes[at] ?? c.holes.find((h) => h.n === kept) ?? c.holes[0]!;
  const facts = [hole.par != null ? `Par ${hole.par}` : null, hole.yds != null ? `${hole.yds} yds` : null, hole.avg != null ? LIVE_COPY.courseAvg(avgText(hole.avg), hole.played) : `${plural(hole.played, 'player')} finished it`].filter(Boolean).join(', ');
  const before = c.holes[c.holes.indexOf(hole) - 1];
  const after = c.holes[c.holes.indexOf(hole) + 1];
  return (
    <Modal open={n != null} onClose={() => onHole(null)} title={LIVE_COPY.holeTitle(hole.n)} description={facts} width={440} head="large" code="CH-16628">
      <ul className="ch-lv-holes">
        {holeScores(c.lanes, hole.n).map((r) => (
          <li key={r.lane.roundId}>
            <button
              data-ctl="CTL-P011-283"
              type="button"
              className="ch-lv-wrow"
              onClick={() => {
                onHole(null);
                onPlayer(r.lane);
              }}
            >
              <span className="ch-lv-wrow__t">
                <b>{r.lane.name || 'Player'}</b>
                {r.score == null && <span>{LIVE_COPY.holeNotYet}</span>}
              </span>
              {r.score != null && (
                <>
                  <ScoreMark score={r.score} par={r.par} hidden />
                  <span className="ch-sr-only">{r.score}</span>
                </>
              )}
              <Icon icon={ChevronRight} size={16} />
            </button>
          </li>
        ))}
      </ul>
      <div className="ch-lv-step">
        {before ? (
          <Button data-ctl="CTL-P011-284" variant="secondary" leftIcon={ChevronLeft} onClick={() => onHole(before.n)}>
            {LIVE_COPY.holeTitle(before.n)}
          </Button>
        ) : (
          <span />
        )}
        {after && (
          <Button data-ctl="CTL-P011-285" variant="secondary" rightIcon={ChevronRight} onClick={() => onHole(after.n)}>
            {LIVE_COPY.holeTitle(after.n)}
          </Button>
        )}
      </div>
      <p className="ch-sr-only" aria-live="polite">
        {LIVE_COPY.holeTitle(hole.n)}
      </p>
    </Modal>
  );
}

/** The qualifier rounds being played (CH-16629), each the way to its standings. */
export function QualifierNowTile({ v }: { v: LiveViewState }) {
  // One player's page holds one of the field: who leads, and how many are out, can't be read from it.
  const one = v.narrowed?.to === 'player';
  const rows = useMemo(() => qualifiersNow(v.listed, v.now ?? Date.now()), [v.listed, v.now]);
  if (one || !rows.length) return null;
  return (
    <Tile title={LIVE_COPY.qualifierTitle(rows.length)} icon={Trophy} flush list code="CH-16629" className="ch-lv-w">
      <ul className="ch-lv-wl">
        {rows.map((q) => {
          const lead = q.leaders[0];
          return (
            <li key={`${q.id}:${q.round}`}>
              <Link data-ctl="CTL-P011-286" prefetch={false} href={rebuiltHref(`/golf/dashboard/qualifiers/${q.id}`, 'coach') ?? '/golf/dashboard/qualifiers'} className="ch-lv-wrow">
                <span className="ch-lv-wrow__t">
                  <b>{v.qualifierNames[q.id] || LIVE_COPY.qualifierPlace(q.round, q.courseName) || 'Qualifier'}</b>
                  <span>
                    {[v.qualifierNames[q.id] && q.round != null ? `Round ${q.round}` : null, LIVE_COPY.qualifierCount(q.out, q.done)].filter(Boolean).join(', ')}
                  </span>
                  {lead && (
                    <span className="ch-lv-wrow__lead">
                      {q.leaders.length > 2 ? `${q.leaders.length} tied for the lead${(q.round ?? 1) > 1 ? ' in' : ''}` : `${q.leaders.map((l) => firstName(l.name)).join(' and ')} ${q.leaders.length > 1 ? 'lead' : 'leads'}`}
                      {(q.round ?? 1) > 1 ? ` round ${q.round}` : ''} at{' '}
                      <b className="ch-num">{toParText(lead.toPar)}</b>
                    </span>
                  )}
                </span>
                <Icon icon={ChevronRight} size={16} />
              </Link>
            </li>
          );
        })}
      </ul>
    </Tile>
  );
}
