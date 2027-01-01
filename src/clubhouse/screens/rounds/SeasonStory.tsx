'use client';

import { useId, useMemo, useState, type MouseEvent, type ReactNode } from 'react';
import Link from 'next/link';
import { ChevronDown, ChevronRight, ChevronUp, ClipboardList, Flag, MapPin, Trophy, type LucideIcon } from 'lucide-react';
import type { ChLibraryRound, ChRoundsLibrary, ChRoundType } from '../../data/rounds-shape';
import { BEFORE_MIN, byKind, countedRounds, RECENT, marksOf, recentForm, seasonLow, topCourses, usualRound, type ChMove, type ChMoveKey, type ChRecent, type ChSeasonLow, type ChUsualRound } from '../../data/rounds-story';
import { filterFor, statsHref, withTypes } from '../../data/stats-filter';
import { formatFixed, formatToPar } from '../../lib/format';
import { plural, pluralWord } from '../../lib/plural';
import { rebuiltHref } from '../../shell/nav';
import { StatFigure } from '../../ui/Brass';
import type { ContextMenuBind } from '../../ui/ContextMenu';
import { DeltaChip, deltaState } from '../../ui/DeltaChip';
import { GolfGlyph, type GolfGlyphName } from '../../ui/golf-glyphs';
import { Icon } from '../../ui/Icon';
import { InlineNotice } from '../../ui/Notices';
import { Segmented } from '../../ui/Segmented';
import { Skeleton } from '../../ui/States';
import { Swap } from '../../ui/Swap';
import { Tile } from '../../ui/Tile';
import { useChSessionState } from '../../lib/session-state';
import { Opens } from './EventBoard';
import { ScorePlate } from './frame/ScorePlate';
import { shortDay, TYPE_LABEL } from './parts';

/**
 * What the player's Rounds page says around the list (1 Jan 2027): is my scoring getting better, what changed, and what is my
 * best so far. Each card answers one of those from the player's own rounds and opens the place that says more.
 */

const STATS = '/golf/dashboard/stats';
/** My stats for the season these cards read, at one part of the game or for one kind of round; null where the page isn't there. */
const gameHref = (section: 'scoring' | 'tee' | 'approach' | 'putting') => {
  const base = rebuiltHref(STATS, 'player');
  return base && `${statsHref(base, filterFor('season'), { tab: 'game' })}#gm-${section}`;
};
const kindHref = (type: ChRoundType) => {
  const base = rebuiltHref(STATS, 'player');
  return base && statsHref(base, withTypes(filterFor('season'), [type]));
};

const MOVES: Record<ChMoveKey, { label: string; glyph: GolfGlyphName | 'birdie' | 'double'; section: 'scoring' | 'tee' | 'approach' | 'putting'; digits: number; suffix?: string; spoken: string }> = {
  fairways: { label: 'Fairways', glyph: 'tee', section: 'tee', digits: 0, suffix: '%', spoken: 'of fairways hit' },
  greens: { label: 'Greens', glyph: 'target', section: 'approach', digits: 0, suffix: '%', spoken: 'of greens hit' },
  putts: { label: 'Putts', glyph: 'putt', section: 'putting', digits: 1, spoken: 'putts a round' },
  birdies: { label: 'Birdies or better', glyph: 'birdie', section: 'scoring', digits: 1, spoken: 'a round' },
  doubles: { label: 'Doubles or worse', glyph: 'double', section: 'scoring', digits: 1, spoken: 'a round' },
};

type CourseGroups = ReadonlyArray<{ key: string; rounds: ChLibraryRound[]; href?: string | null }>;

function tell(data: ChRoundsLibrary, courseGroups: CourseGroups) {
  const { list } = data.rounds;
  const counted = data.rounds.error ? [] : countedRounds(list, data.season);
  const holes = data.extras?.holes;
  return {
    counted,
    recent: recentForm(counted, holes),
    low: seasonLow(counted, holes),
    usual: usualRound(counted, holes),
    /** Asked for, and didn't come. */
    holesFailed: holes === null,
    kinds: data.rounds.error ? [] : byKind(list, data.season),
    courses: topCourses(courseGroups),
    courseCount: courseGroups.filter((g) => g.href !== undefined).length,
    /** A round these steps can't read. `StoryFault` throws it inside the cards' own boundary, so it costs them and not the page. */
    fault: undefined as unknown,
  };
}
export type SeasonStoryData = ReturnType<typeof tell>;

/** What the page has to say, worked out once from what it loaded. Nothing is drawn for a season with no counted round. */
export function useSeasonStory(data: ChRoundsLibrary, courseGroups: CourseGroups): SeasonStoryData {
  return useMemo(() => {
    try {
      return tell(data, courseGroups);
    } catch (fault) {
      return { counted: [], recent: null, low: null, usual: null, holesFailed: false, kinds: [], courses: [], courseCount: 0, fault };
    }
  }, [data, courseGroups]);
}

export function StoryFault({ story }: { story: SeasonStoryData }): null {
  if (story.fault) throw story.fault;
  return null;
}

interface Opening {
  href: (r: ChLibraryRound) => string | null;
  onOpen: (r: ChLibraryRound) => void;
  /** The round's own menu, as its row in the list has it: right-click, or a hold on the phone. */
  bind: (r: ChLibraryRound) => ContextMenuBind;
}

/** A new-tab click isn't this page opening a round, so it leaves no note for the way back (parts.tsx, RoundRow). */
const plainClick = (e: MouseEvent) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;

/** A link where there is somewhere to go, else the same box standing still. */
function Go({ href, className, children, onClick, bind, 'data-ctl': ctl }: { href: string | null; className: string; children: ReactNode; onClick?: () => void; bind?: ContextMenuBind; 'data-ctl': string }) {
  return href ? (
    <Link data-ctl={ctl} prefetch={false} href={href} className={`${className} is-link`} {...bind} onClick={(e) => plainClick(e) && onClick?.()}>
      {children}
    </Link>
  ) : (
    <span className={className}>{children}</span>
  );
}

const moveText = (m: ChMove, v: number) => `${formatFixed(v, MOVES[m.key].digits)}${MOVES[m.key].suffix ?? ''}`;

/** One part of the game: what it was, what it is, and whether that is a real change. */
function MoveRow({ m, against, sized }: { m: ChMove; against: ChRecent['against']; sized: boolean }) {
  const { label, glyph, section, digits, spoken } = MOVES[m.key];
  return (
    <li>
      <Go data-ctl="CTL-P011-301" href={gameHref(section)} className="ch-rd-move">
        <span className="ch-br-seat ch-br-seat--wash ch-br-seat--md" aria-hidden="true">
          {glyph === 'birdie' || glyph === 'double' ? (
            <span className="ch-rd-marks is-key">
              <i className={`is-${glyph}`} />
            </span>
          ) : (
            <GolfGlyph name={glyph} size={16} />
          )}
        </span>
        <span className="ch-rd-move__k">{label}</span>{' '}
        <span className="ch-rd-move__v ch-num">
          {/* One round's count is whole: 14 greens, not 14.0. */}
          <b>{against === 'others' ? `${Math.round(m.now)}${MOVES[m.key].suffix ?? ''}` : moveText(m, m.now)}</b> <span className="ch-sr-only">{spoken}</span>
        </span>{' '}
        {m.before != null && (
          <span className="ch-rd-move__b ch-num">
            <span className="ch-sr-only">{against === 'before' ? 'from' : 'in your best round, and in the others'}</span> {moveText(m, m.before)}
          </span>
        )}
        {/* With too few rounds on a side there is no spread to judge a difference by: both figures stand, and no verdict. */}
        {against === 'before' && sized && (
          <>
            {' '}
            <span className="ch-rd-move__d">
              {m.delta != null && m.se != null && <DeltaChip value={m.delta} se={m.se} better={m.better} unit={MOVES[m.key].suffix ? 'pts' : 'strokes'} digits={digits} against="against the rounds before" />}
            </span>
          </>
        )}
      </Go>
    </li>
  );
}

/** The comparison in words, which never claim more than the chip does. */
function recentLine(recent: ChRecent, all: number): string {
  const { before } = recent;
  if (before.avg == null || before.delta == null) return `${plural(RECENT + BEFORE_MIN - all, 'more counted round')} to see what changed`;
  const state = deltaState(before.delta, before.se, 'lower');
  const was = `${formatFixed(before.avg, 1)} over the ${before.rounds} before`;
  return state === 'gain' ? `Better than ${was}` : state === 'loss' ? `Up from ${was}` : `No clear change from ${was}`;
}

/** How many changes the phone shows before its list: the clearest ones, the rest one tap away. */
const FIRST = 3;
/** The clearest changes first (by how far each clears its own spread), then put back in the card's order. */
function splitMoves(moves: readonly ChMove[], cut: boolean): [ChMove[], ChMove[]] {
  if (!cut || moves.length <= FIRST + 1) return [[...moves], []];
  const clear = (m: ChMove) => (m.delta != null && m.se ? Math.abs(m.delta) / m.se : 0);
  const top = new Set([...moves].sort((a, b) => clear(b) - clear(a)).slice(0, FIRST));
  return [moves.filter((m) => top.has(m)), moves.filter((m) => !top.has(m))];
}

/** The newest counted rounds, oldest first as the chart above reads, with the average they make and what changed in them. */
export function RecentRounds({ story, open, phone }: { story: SeasonStoryData; open: Opening; phone: boolean }) {
  const [all, setAll] = useChSessionState('moves', false);
  const restId = useId();
  const { recent, counted, holesFailed } = story;
  if (!recent) return null;
  const n = recent.rounds.length;
  const compared = recent.against === 'before';
  /** Some part's change can be judged, so the rows keep a column for it. */
  const sized = compared && recent.moves.some((m) => m.delta != null && m.se != null);
  const [first, rest] = splitMoves(recent.moves, phone);
  const row = (m: ChMove) => <MoveRow key={m.key} m={m} against={recent.against} sized={sized} />;
  const scores = recent.rounds.map((r) => r.score);
  const [lo, hi] = [Math.min(...scores), Math.max(...scores)];
  return (
    <Tile className="ch-rd-recent" rank="lead" title={`Last ${n} counted rounds`} list>
      <div className="ch-rd-recent__in">
        <div className="ch-rd-recent__l">
          {/* Until there is something to compare, their average is the season's, which the masthead has already said: how far apart they are is new. */}
          <StatFigure
            size="lg"
            label={compared ? 'Average score' : 'Low to high'}
            value={compared ? formatFixed(recent.avg, 1) : lo === hi ? lo : `${lo} to ${hi}`}
            delta={compared && <DeltaChip value={recent.before.delta} se={recent.before.se} better="lower" against="against the rounds before" />}
            context={<span className="ch-num">{recentLine(recent, counted.length)}</span>}
          />
          <ol className="ch-rd-tix">
            {[...recent.rounds].reverse().map((r) => (
              <li key={r.id}>
                <Go data-ctl="CTL-P011-302" href={open.href(r)} className="ch-rd-tik ch-br-press" bind={open.bind(r)} onClick={() => open.onOpen(r)}>
                  <span className="ch-rd-tik__d ch-num">{shortDay(r.date)}</span> <b className="ch-num">{r.score}</b>{' '}
                  <ScorePlate toPar={r.toPar} text={formatToPar(r.toPar)} label={r.toPar == null ? 'no score to par' : formatToPar(r.toPar)} /> <span className="ch-rd-tik__c">{r.course}</span>
                </Go>
              </li>
            ))}
            {Array.from({ length: RECENT - n }, (_, i) => (
              <li key={`next-${i}`} aria-hidden="true">
                <span className="ch-rd-tik is-next">{i === 0 && 'Next'}</span>
              </li>
            ))}
          </ol>
        </div>
        {recent.moves.length > 0 && (
          <div className={'ch-rd-recent__r' + (sized ? '' : ' is-two')}>
            <div className="ch-rd-moves__h">
              <h3>{compared ? 'What changed' : 'What your best round had'}</h3>
              <span aria-hidden="true">{compared ? 'Now' : 'Best'}</span>
              <span aria-hidden="true">{compared ? 'Before' : 'Others'}</span>
              {sized && <span aria-hidden="true" className="ch-rd-moves__d" />}
            </div>
            <ul className={'ch-rd-moves' + (sized ? '' : ' is-two')}>
              {first.map(row)}
            </ul>
            {rest.length > 0 && (
              <>
                <Opens open={all} id={restId}>
                  <ul className={'ch-rd-moves' + (sized ? '' : ' is-two')}>{rest.map(row)}</ul>
                </Opens>
                <button data-ctl="CTL-P011-308" type="button" className="ch-rd-allcourses" aria-expanded={all} aria-controls={all ? restId : undefined} onClick={() => setAll((v) => !v)}>
                  {all ? 'Show fewer' : `Show all ${recent.moves.length}`}
                  <Icon icon={all ? ChevronUp : ChevronDown} size={16} />
                </button>
              </>
            )}
            {holesFailed && <p className="ch-rd-quiet">Birdies and doubles didn’t load.</p>}
          </div>
        )}
      </div>
    </Tile>
  );
}

const aheadText = (low: ChSeasonLow) =>
  low.only
    ? 'One more counted round starts the comparison'
    : low.ahead == null
      ? 'The only counted round with a score to par'
      : low.ahead === 0
        ? 'Matched again this season'
        : `${plural(low.ahead, 'stroke')} better${low.by === 'par' ? ' to par' : ''} than the next`;

/** The season's low on the green plaque: the page's one brass figure. The whole plaque opens the round. */
export function SeasonLow({ low, open }: { low: ChSeasonLow; open: Opening }) {
  const { round: r, holes } = low;
  return (
    <section className="ch-rd-low ch-br-green" aria-labelledby="ch-rd-low-t">
      <h2 id="ch-rd-low-t">{low.only ? 'First counted round' : 'Season best'}</h2>
      <Go data-ctl="CTL-P011-303" href={open.href(r)} className="ch-rd-low__go" bind={open.bind(r)} onClick={() => open.onOpen(r)}>
        <span className="ch-rd-low__n">
          <b className="ch-num">{r.score}</b>
          {r.toPar != null && <span className="ch-num">{formatToPar(r.toPar)}</span>}
        </span>{' '}
        <span className="ch-rd-low__c">{r.course}</span>{' '}
        <span className="ch-rd-low__m ch-num">{[shortDay(r.date), r.type ? TYPE_LABEL[r.type] : null].filter(Boolean).join(', ')}</span>{' '}
        {holes && (
          <span className="ch-rd-marks is-low" aria-hidden="true">
            {/* A gap between results, so the run is a tally and not holes 1 to 18. */}
            {marksOf(holes).map((m, i, all) => (
              <i key={i} className={`is-${m}${i > 0 && all[i - 1] !== m ? ' is-first' : ''}`} />
            ))}
          </span>
        )}
        <span className="ch-rd-low__f ch-num">
          {r.out != null && r.inn != null && (
            <span>
              <b>{r.out}</b> out, <b>{r.inn}</b> in
            </span>
          )}{' '}
          {holes && (
            <span>
              <b>{holes.birdies}</b> {pluralWord(holes.birdies, 'birdie')}
            </span>
          )}{' '}
          {r.putts != null && (
            <span>
              <b>{r.putts}</b> putts
            </span>
          )}
        </span>{' '}
        <span className="ch-rd-low__w ch-num">
          {aheadText(low)}
          <Icon icon={ChevronRight} size={16} />
        </span>
      </Go>
    </section>
  );
}

const RESULTS: ReadonlyArray<[keyof ChUsualRound['each'], string, string]> = [
  ['birdies', 'birdie', 'Birdies or better'],
  ['pars', 'par', 'Pars'],
  ['bogeys', 'bogey', 'Bogeys'],
  ['doubles', 'double', 'Doubles or worse'],
];

/** Eighteen holes as a card is marked by hand, circles under par and squares over, each result's marks beside its own figure: a tally, not an order of play. */
function Usual({ usual }: { usual: ChUsualRound }) {
  const href = gameHref('scoring');
  return (
    <Go data-ctl="CTL-P011-304" href={href} className="ch-rd-usual">
      <span className="ch-rd-res">
        {RESULTS.map(([k, mark, label]) => (
          <span key={k} className="ch-rd-res__r">
            <span>{label}</span> <b className="ch-num">{formatFixed(usual.each[k], 1)}</b>
            <span className="ch-rd-marks is-run" aria-hidden="true">
              {usual.marks
                .filter((m) => m === mark)
                .map((m, i) => (
                  <i key={i} className={`is-${m}`} />
                ))}
            </span>
          </span>
        ))}
      </span>
      {usual.out != null && usual.inn != null && (
        <span className="ch-rd-nines ch-num">
          <span>
            Front nine <b>{formatFixed(usual.out, 1)}</b>
          </span>{' '}
          <span>
            Back nine <b>{formatFixed(usual.inn, 1)}</b>
          </span>
        </span>
      )}
    </Go>
  );
}

/** One scale for a card's lines: the farthest over and under par any of them goes. */
const parAxis = (toPars: number[]) => ({ over: Math.max(0, ...toPars), under: Math.max(0, ...toPars.map((v) => -v)) });
/** An average to par drawn from the card's own par line: over to the right, under to the left. */
function ParLine({ toPar, over, under }: { toPar: number; over: number; under: number }) {
  const span = Math.max(over + under, 1);
  return (
    <span className="ch-rd-kind__bar" aria-hidden="true">
      <i className={toPar < 0 ? 'is-under' : undefined} style={{ insetInlineStart: `${((toPar < 0 ? under + toPar : under) / span) * 100}%`, width: `${(Math.abs(toPar) / span) * 100}%` }} />
      <em style={{ insetInlineStart: `${(under / span) * 100}%` }} />
    </span>
  );
}

/** Tournaments, qualifiers and practice on one line from par. */
function Kinds({ kinds }: { kinds: SeasonStoryData['kinds'] }) {
  const axis = parAxis(kinds.map((k) => k.toPar));
  return (
    <ul className="ch-rd-kinds">
      {kinds.map((k) => (
        <li key={k.type}>
          <Go data-ctl="CTL-P011-305" href={kindHref(k.type)} className="ch-rd-kind">
            <span className="ch-rd-kind__k">{TYPE_LABEL[k.type]}</span>{' '}
            <span className="ch-rd-kind__n ch-num">
              {plural(k.rounds, 'round')}
              {k.rounds > 1 ? `, best ${formatToPar(k.best)}` : ''}
              {k.type === 'practice' ? ', not in your average' : ''}
            </span>{' '}
            <b className="ch-rd-kind__v ch-num">{formatToPar(k.toPar, 1)}</b>
            <ParLine toPar={k.toPar} {...axis} />
          </Go>
        </li>
      ))}
    </ul>
  );
}

function Courses({ story, onAll }: { story: SeasonStoryData; onAll: () => void }) {
  const axis = parAxis(story.courses.flatMap((c) => c.toPar ?? []));
  return (
    <>
      <ul className="ch-rd-courses">
        {story.courses.map((c) => (
          <li key={c.href ?? c.name}>
            <Go data-ctl="CTL-P011-306" href={c.href} className="ch-rd-crs">
              <span className="ch-rd-crs__n">{c.name}</span>{' '}
              <span className="ch-rd-crs__r ch-num">
                {plural(c.rounds, 'full round')}, best {c.best}
              </span>{' '}
              {c.toPar != null && (
                <b className="ch-num">
                  {formatToPar(c.toPar, 1)} <span className="ch-sr-only">a round</span>
                </b>
              )}
              {c.toPar != null && <ParLine toPar={c.toPar} {...axis} />}
            </Go>
          </li>
        ))}
      </ul>
      {story.courseCount > story.courses.length && (
        <button data-ctl="CTL-P011-307" type="button" className="ch-rd-allcourses" onClick={onAll}>
          All {story.courseCount} courses
          <Icon icon={ChevronRight} size={16} />
        </button>
      )}
    </>
  );
}

/** Why the usual eighteen isn't there: the read failed, or no round has its holes yet. */
function NoUsual({ failed, onRetry, retrying }: { failed: boolean; onRetry: () => void; retrying: boolean }) {
  return failed ? (
    <InlineNotice title="Your hole results didn’t load" body="Your rounds are all here. Try again to see what they are made of." onRetry={onRetry} retrying={retrying} />
  ) : (
    <p className="ch-rd-quiet">Fills in from an 18-hole round scored hole by hole.</p>
  );
}

type Part = 'holes' | 'kinds' | 'courses';
const PART_TITLE: Record<Part, string> = { holes: 'Your usual 18', kinds: 'By event', courses: 'Courses' };
const PART_ICON: Record<Part, LucideIcon> = { holes: ClipboardList, kinds: Trophy, courses: MapPin };

/**
 * What the season is made of: three cards side by side on a desk, one card with a switch on the phone. A part with nothing to
 * say isn't offered.
 */
export function SeasonParts({ story, phone, onAll, onRetry, retrying }: { story: SeasonStoryData; phone: boolean; onAll: () => void; onRetry: () => void; retrying: boolean }) {
  const [[at, from], setAt] = useState<[Part, Part]>(['holes', 'holes']);
  const parts: Part[] = ['holes', ...(story.kinds.length ? (['kinds'] as const) : []), ...(story.courses.length ? (['courses'] as const) : [])];
  const part = parts.includes(at) ? at : 'holes';
  const usualMeta = story.usual ? (story.usual.rounds === story.usual.of ? plural(story.usual.rounds, 'round') : `${story.usual.rounds} of ${plural(story.usual.of, 'round')}`) : undefined;
  const meta: Record<Part, ReactNode> = { holes: usualMeta, kinds: 'Average to par', courses: 'All seasons' };
  const body: Record<Part, ReactNode> = {
    holes: story.usual ? <Usual usual={story.usual} /> : <NoUsual failed={story.holesFailed} onRetry={onRetry} retrying={retrying} />,
    kinds: <Kinds kinds={story.kinds} />,
    courses: <Courses story={story} onAll={onAll} />,
  };
  if (!phone)
    return (
      <div className="ch-rd-parts" data-n={parts.length}>
        {parts.map((p) => (
          <Tile key={p} icon={PART_ICON[p]} title={PART_TITLE[p]} meta={meta[p]} list>
            {body[p]}
          </Tile>
        ))}
      </div>
    );
  return (
    <Tile className="ch-rd-parts1 ch-br-seg" title="More about your rounds" list>
      <Segmented
        label="Show"
        block
        redraws
        value={part}
        onChange={(p) => setAt([p, part])}
        options={parts.map((p) => ({ value: p, label: p === 'holes' ? 'Holes' : p === 'kinds' ? 'Events' : 'Courses' }))}
      />
      <Swap swapKey={part} kind="slide" dir={parts.indexOf(part) > parts.indexOf(from) ? 1 : -1}>
        <p className="ch-rd-parts1__k">
          <span>{PART_TITLE[part]}</span> {meta[part] != null && <span className="ch-num">{meta[part]}</span>}
        </p>
        {body[part]}
      </Swap>
    </Tile>
  );
}

/** Marks the season's low in the list: the word, with a brass flag. */
export function LowMark() {
  return (
    <span className="ch-rd-lowmark">
      <Icon icon={Flag} size={12} />
      Season best
    </span>
  );
}

/** Whether the page last stood with counted rounds, so its loading page leaves these cards' room, or doesn't. */
export const storySeen: { current: 'many' | 'one' | 'none' } = { current: 'many' };

/** The first two cards in waiting: their own boxes and titles, bars where the figures land. */
export function StorySkeleton() {
  if (storySeen.current === 'one')
    return (
      <div className="ch-rd-story" data-n={1} aria-hidden="true">
        <div className="ch-rd-low is-wait">
          <h2>First counted round</h2>
          <span className="ch-rd-low__go" />
        </div>
      </div>
    );
  return (
    <div className="ch-rd-story" data-n={2} aria-hidden="true">
      <Tile className="ch-rd-recent" rank="lead" title={`Last ${RECENT} counted rounds`} list>
        <div className="ch-rd-recent__in">
          <div className="ch-rd-recent__l">
            <div className="ch-br-fig">
              <Skeleton width={84} height={12} />
              <Skeleton width={96} height={41} />
              <Skeleton width={170} height={12} />
            </div>
            <div className="ch-rd-tix">
              {Array.from({ length: RECENT }, (_, i) => (
                <span key={i} className="ch-rd-tik">
                  <Skeleton width={36} height={10} />
                  <Skeleton width={30} height={24} />
                  <Skeleton width={34} height={30} radius={8} />
                </span>
              ))}
            </div>
          </div>
          <div className="ch-rd-recent__r">
            <div className="ch-rd-moves__h">
              <Skeleton width={96} height={12} />
            </div>
            <div className="ch-rd-moves">
              {Array.from({ length: 5 }, (_, i) => (
                <span key={i} className="ch-rd-move">
                  <Skeleton width={30} height={30} radius={8} />
                  <Skeleton width={[72, 58, 46, 104, 112][i]!} height={12} />
                </span>
              ))}
            </div>
          </div>
        </div>
      </Tile>
      <div className="ch-rd-low is-wait">
        <h2>Season best</h2>
        <span className="ch-rd-low__go" />
      </div>
    </div>
  );
}

/** The desk's three cards in waiting. On the phone they come after the list, past what the loading page draws. */
export function PartsSkeleton() {
  return (
    <div className="ch-rd-parts" data-n={3} aria-hidden="true">
      {(['holes', 'kinds', 'courses'] as const).map((p) => (
        <Tile key={p} icon={PART_ICON[p]} title={PART_TITLE[p]} list>
          <span className="ch-rd-wait">
            {[100, 72, 86, 64].map((w) => (
              <Skeleton key={w} width={`${w}%`} height={14} />
            ))}
          </span>
        </Tile>
      ))}
    </div>
  );
}
