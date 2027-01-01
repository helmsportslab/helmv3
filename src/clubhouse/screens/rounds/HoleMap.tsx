'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { avgToPar, shortDate, type ChCourseHole } from '../../data/course-page-shape';
import { holeLabel } from '../../data/hole-label';
import { haptic } from '../../lib/haptics';
import { formatFixed, formatToPar } from '../../lib/format';
import { plural } from '../../lib/plural';
import { useChPhone } from '../../lib/use-phone';
import { Icon } from '../../ui/Icon';
import { ScoreMark } from '../../ui/ScoreMark';
import { Segmented } from '../../ui/Segmented';
import { scoreMix } from '../../data/course-insights';
import { MixBar, mixWords } from './CourseCosts';
import { FadeNum, SwapFade, Travel } from './course-motion';
import { PieceCard } from './PieceCard';

/**
 * The chosen hole of a course (design A, 31 Dec 2026): what the player averages there, the facts past their floors and every
 * past score, each opening its round at that hole; or, on List, all of them in a table. The bars in the masthead
 * (`HoleBars`) are the map: they and this card share the chosen hole.
 */

const spoken = (v: number) => (Math.abs(v) < 0.05 ? 'level' : `${v > 0 ? 'plus' : 'minus'} ${formatFixed(Math.abs(v), 1)}`);
/** "+0.8", "−0.3", or "E" when it rounds to 0.0. */
export const avgWords = avgToPar;

/** The hole to work on: the highest average over par among the tinted holes; null when none is tinted over. */
export function mostToGain(holes: readonly ChCourseHole[]): number | null {
  const over = holes.filter((h) => (h.stats.tint === 'o1' || h.stats.tint === 'o2') && h.stats.avg != null);
  if (!over.length) return null;
  return over.reduce((a, h) => ((h.stats.avg as number) > (a.stats.avg as number) ? h : a)).n;
}

/** What a tile says to VoiceOver: "Hole 14, par 4, plus 0.8 average over 6 rounds, most to gain". */
export function tileLabel(h: ChCourseHole, gain: boolean): string {
  const s = h.stats;
  const par = h.par != null ? `, par ${h.par}` : '';
  const hole = `Hole ${holeLabel(h.n)}`;
  if (s.n === 0) return `${hole}, not played here`;
  if (s.n === 1) return `${hole}${par}, played once, ${spoken(s.avg as number).replace('level', 'level par')}`;
  if (s.state === 'early') return `${hole}${par}, early read, ${spoken(s.avg as number)} average over ${s.n} rounds`;
  const level = s.tint === 'l' ? ', about level' : '';
  return `${hole}${par}${level}, ${spoken(s.avg as number)} average over ${s.n} rounds${gain ? ', most to gain' : ''}`;
}

/** The facts of a hole, each only past its floor: fairways and greens from two tries, putts when the hole has an average. */
export function holeFacts(h: ChCourseHole): { label: string; value: string }[] {
  const s = h.stats;
  const out: { label: string; value: string }[] = [];
  if (s.fairways[1] >= 2) out.push({ label: 'Fairway hit', value: `${s.fairways[0]} of ${s.fairways[1]}` });
  if (s.greens[1] >= 2) out.push({ label: 'Green hit', value: `${s.greens[0]} of ${s.greens[1]}` });
  if (s.putts != null) out.push({ label: 'Putts', value: formatFixed(s.putts, 1) });
  return out;
}

/** Past scores shown before "All": one row on the phone, two on a desk. */
const PILLS = { phone: 8, desk: 16 } as const;

/** A nine-hole course: holes 10 to 18 have no par and no play here, so only the front nine is drawn. */
export function shownHoles(holes: readonly ChCourseHole[]): readonly ChCourseHole[] {
  return holes.length > 9 && holes.slice(9).every((h) => h.par == null && h.stats.n === 0) ? holes.slice(0, 9) : holes;
}

/** The hole the page opens on when none is asked for: the one that costs most, however few the plays; else the first. */
export function firstHole(holes: readonly ChCourseHole[]): number {
  const top = holes.reduce<ChCourseHole | null>((a, h) => (h.stats.avg != null && h.stats.avg > (a?.stats.avg ?? 0) ? h : a), null);
  return mostToGain(holes) ?? top?.n ?? holes[0]?.n ?? 1;
}

const averageOf = (h: ChCourseHole) => avgWords(h.stats.avg as number);
const toneOf = (h: ChCourseHole) => (h.stats.avg == null || Math.abs(h.stats.avg) < 0.05 ? '' : h.stats.avg < 0 ? 'is-under' : 'is-over');

export function HoleMap({ holes, selected, onSelect, coverage, sample, who = null, told = false }: { holes: readonly ChCourseHole[]; selected: number; onSelect: (n: number) => void; coverage: string | null; sample: number; /** The coach's player; null on the player's own page. */ who?: string | null; /** The card beside this one already draws how the chosen hole's scores fell. */ told?: boolean }) {
  const phone = useChPhone();
  const [view, setView] = useState<'map' | 'list'>('map');
  const [trip, setTrip] = useState<{ n: number; dir: 1 | -1 }>({ n: 0, dir: 1 });
  const at = Math.max(0, holes.findIndex((h) => h.n === selected));
  const hole = holes[at]!;
  const [allFor, setAllFor] = useState<number | null>(null);
  const step = (dir: 1 | -1) => {
    haptic('select');
    setTrip((t) => ({ n: t.n + 1, dir }));
    onSelect(holes[(at + dir + holes.length) % holes.length]!.n);
  };
  const list = view === 'list';
  const gain = mostToGain(holes);
  const title = list ? 'Every hole' : `Hole ${holeLabel(hole.n)}`;
  const facts = [hole.par != null ? `Par ${hole.par}` : null, hole.yards ? `${hole.yards} yards` : null].filter(Boolean).join(', ');
  const sub = list ? (who ? 'Scores against par. A tap marks the hole above.' : 'Your scores against par. A tap marks the hole above.') : facts;
  return (
    <PieceCard
      className="ch-hmap-card"
      id="ch-hmap-detail"
      title={<span id="ch-hmap-h">{title}</span>}
      sub={sub}
      action={
        list ? undefined : (
          <div className="ch-hmap__steps">
            <button data-ctl="CTL-P011-027" type="button" className="ch-hmap__step" aria-label="Previous hole" onClick={() => step(-1)}>
              <Icon icon={ChevronLeft} size={20} />
            </button>
            <button data-ctl="CTL-P011-028" type="button" className="ch-hmap__step" aria-label="Next hole" onClick={() => step(1)}>
              <Icon icon={ChevronRight} size={20} />
            </button>
          </div>
        )
      }
    >
      <div className="ch-hmap-switch ch-br-seg">
        <Segmented
          label="Show the holes as"
          block={phone}
          value={view}
          onChange={(v) => {
            haptic('select');
            setView(v);
          }}
          options={[
            { value: 'map', label: 'Map' },
            { value: 'list', label: 'List' },
          ]}
        />
      </div>
      <SwapFade swap={view}>
        {list ? (
          <HoleList holes={holes} selected={hole.n} onSelect={onSelect} gain={gain} from={coverage ?? `From ${plural(sample, 'round')} with hole scores`} />
        ) : (
          <Travel trip={trip}>
            <HoleDetail hole={hole} told={told} steady={holes.some((h) => holeFacts(h).length > 0)} all={allFor === hole.n} onAll={() => setAllFor(hole.n)} />
            {coverage && <p className="ch-ch-sec__note">{coverage}</p>}
          </Travel>
        )}
      </SwapFade>
    </PieceCard>
  );
}

function HoleDetail({ hole, told, steady, all, onAll }: { hole: ChCourseHole; told: boolean; /** Some hole here has its facts, so every hole keeps their room. */ steady: boolean; all: boolean; onAll: () => void }) {
  const { stats: s } = hole;
  const most = useChPhone() ? PILLS.phone : PILLS.desk;
  const plays = all ? hole.plays : hole.plays.slice(0, most);
  const facts = holeFacts(hole);
  return (
    <div className={`ch-hmap-d${steady ? ' is-steady' : ''}`}>
      {s.n === 0 ? (
        <p className="ch-hmap-d__v">
          <span>Not played here yet.</span>
        </p>
      ) : (
        <p className="ch-hmap-d__v">
          <b className="ch-num">
            <FadeNum text={averageOf(hole)} />
          </b>{' '}
          <span>{s.n === 1 ? 'played once' : s.state === 'early' ? `early read, ${s.n} times` : `average to par, ${s.n} times`}</span>
        </p>
      )}
      {s.n >= 2 && !told && (
        <div className="ch-hmap-d__mix">
          <MixBar mix={scoreMix(hole.plays)} />
          <span className="ch-num" aria-hidden="true">{mixWords(scoreMix(hole.plays))}</span>
        </div>
      )}
      {facts.length > 0 && (
        <dl className="ch-hmap-d__f">
          {facts.map((f) => (
            <div key={f.label}>
              <dt>{f.label}</dt>
              <dd className="ch-num">{f.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {plays.length > 0 && (
        <>
          <h3 className="ch-hmap-d__h">Past scores here</h3>
          <div className="ch-hmap-d__plays">
            {plays.map((p) => (
              <Link data-ctl="CTL-P011-030" prefetch={false} key={p.roundId} className="ch-hmap-d__pill" href={`/golf/dashboard/rounds/${p.roundId}?hole=${hole.n}`}>
                <ScoreMark score={p.score} par={p.par} size="sm" hidden />
                <span className="ch-num">
                  {shortDate(p.date)}
                  <span className="ch-sr-only">{`: ${p.score} on par ${p.par}. Open the round at this hole`}</span>
                </span>
              </Link>
            ))}
            {!all && hole.plays.length > most && (
              <button data-ctl="CTL-P011-031" type="button" className="ch-hmap-d__all" onClick={onAll}>
                All {hole.plays.length}
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function HoleList({ holes, selected, onSelect, gain, from }: { holes: readonly ChCourseHole[]; selected: number; onSelect: (n: number) => void; gain: number | null; from: string }) {
  return (
    <div className="ch-hmap-listv">
      <table className="ch-hmap-list">
        <thead>
          <tr>
            <th scope="col">Hole</th>
            <th scope="col">Par</th>
            <th scope="col">Average</th>
            <th scope="col">Best</th>
            <th scope="col">Times</th>
          </tr>
        </thead>
        <tbody className="ch-num">
          {holes.map((h) => (
            <tr data-ctl="CTL-P011-241" key={h.n} className={h.n === selected ? 'is-sel' : undefined} onClick={() => onSelect(h.n)}>
              <th scope="row">
                <button
                  data-ctl="CTL-P011-029"
                  type="button"
                  className="ch-hmap-list__go"
                  aria-pressed={h.n === selected}
                  aria-label={tileLabel(h, gain === h.n)}
                  onClick={(e) => {
                    e.stopPropagation();
                    haptic('select');
                    onSelect(h.n);
                  }}
                >
                  {holeLabel(h.n)}
                </button>
              </th>
              <td>{h.par ?? '–'}</td>
              <td className={toneOf(h)}>
                <FadeNum text={h.stats.n === 0 ? 'Not played' : averageOf(h)} />
              </td>
              <td>{h.stats.best == null ? '–' : formatToPar(h.stats.best)}</td>
              <td>{h.stats.n}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="ch-ch-sec__note">
        {from}
        {gain != null && `. Most to gain: hole ${holeLabel(gain)}`}
      </p>
    </div>
  );
}
