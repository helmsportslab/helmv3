'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import Link from 'next/link';
import { ChevronRight, Flag } from 'lucide-react';
import { distribution, type ChReviewHole, type ChReviewTypeEdit, type ChRoundReview } from '../../data/round-review-shape';
import { HISTORY_FAILED, type ChReviewHistory, type ChUsualFigures } from '../../data/round-history-shape';
import type { ChDebrief } from '../../data/round-debrief-shape';
import { courseHref } from '../../data/course-key';
import { shortDate } from '../../data/course-page-shape';
import { holeLabel } from '../../data/hole-label';
import { changeTone, formatFixed, formatSigned, formatToPar, NO_DATA } from '../../lib/format';
import { haptic } from '../../lib/haptics';
import { useChInApp } from '../../lib/in-app-files';
import { FORMER_MEMBER } from '../../lib/person-fallback';
import { plural, pluralWord } from '../../lib/plural';
import { useChReducedMotion } from '../../lib/reduced-motion';
import { sgBaseline, sgShare } from '../../lib/sg';
import { useBackTo } from '../../lib/back-to';
import { chScrollIntoView } from '../../lib/smooth-scroll';
import { useChPhone } from '../../lib/use-phone';
import { useRefresh } from '../../lib/use-refresh';
import { rebuiltHref } from '../../shell/nav';
import { PhoneTop } from '../../shell/phone-chrome';
import { Icon } from '../../ui/Icon';
import { InlineNotice } from '../../ui/Notices';
import { PageRefreshNotice } from '../../ui/RefreshNotice';
import { SectionBoundary } from '../../ui/SectionBoundary';
import { Segmented } from '../../ui/Segmented';
import { DigitRoll } from '../../ui/DigitRoll';
import { EmptyState, SkelLine } from '../../ui/States';
import { StatTerm } from '../../ui/StatTerm';
import { Tile } from '../../ui/Tile';
import { WaitingUnder } from './CarriedRoundHero';
import { CoachNote } from './CoachNote';
import { CourseLink, FirstHere } from './CourseLink';
import { HoleCard } from './HoleCard';
import { RecordChips } from './RecordChips';
import { RoundCorrections, shownCorrections } from './RoundCorrections';
import { RoundActions, RoundMenuSheets } from './RoundMenu';
import { RoundSays, saysFigures } from './RoundSays';
import { AroundGreenCard, ByParCard, DecidedCard, headFigures, RoundsHereCard, UsualKey } from './RoundStory';
import { PuttingViz, ScoreFlow, TeeToGreen } from './RoundZones';
import { hasCard, shownStrokesGained } from './card/card-model';
import { useJustSubmitted } from './card/just-submitted';
import { PrintOnly, RoundCard, ShareCard, useCardModel } from './card/RoundCard';
import { DeskBar, useDeskKeys } from './frame/DeskBar';
import { RoundsBarTitle, RoundsHead } from './frame/RoundsHead';
import { TYPE_LABEL } from './labels';
import { checkedRecap } from './recap-check';
import { openedFromLibrary } from './return-state';
import { useArrivalGlide } from './round-glide';
import { approachFinish, flow, headline, puttSplit, teeMisses, turningStretch } from './round-insights';
import { againstUsual } from './round-story';
import { useCoachHelmReview } from './use-coachhelm-review';
import { useRoundRecap } from './use-round-recap';

/** A coach is looking at a player's round. The loader says so outright; a name alone also means it, for a review built without it (a fixture). */
export const isCoachView = (r: ChRoundReview) => r.coachView ?? r.playerName != null;

/** Where "back" goes: the player's Rounds, or for a coach, that player's rounds on Stats (D-53); a player who left is not on Stats, so theirs goes to Rounds. */
export function reviewBack(r: ChRoundReview): { label: string; href: string } {
  return isCoachView(r) && !r.playerFormer ? { label: r.playerName ?? 'Stats', href: `/golf/dashboard/stats?player=${r.playerId}&tab=rounds` } : { label: 'Rounds', href: '/golf/dashboard/rounds' };
}

const AND = new Intl.ListFormat('en-US', { style: 'long', type: 'conjunction' });

/** CH-11216: what the review's supporting reads (the tee, the coach's read of the player's name, the corrections) left out, in words. */
function missingDetails(r: ChRoundReview): string {
  const gone = [r.teeError ? 'tee’s yardage' : null, r.playerError ? 'player’s name' : null, r.correctionsError ? 'corrections asked for' : null].filter((g): g is string => !!g);
  const many = gone.length > 1 || !!r.correctionsError;
  return `The ${AND.format(gone.map((g, i) => (i ? `the ${g}` : g)))} ${many ? 'are' : 'is'} missing; the scores are right. Try again.`;
}

/** The hole a review opens on: the first one over par (the board's choice), else the first. */
export function firstHole(holes: ChReviewHole[]): number {
  return holes.find((h) => h.score != null && h.par != null && h.score > h.par)?.n ?? holes[0]?.n ?? 1;
}

const SG_LEGS: Array<[keyof Omit<NonNullable<ChRoundReview['strokesGained']>, 'total'>, string]> = [
  ['tee', 'Off the tee'],
  ['approach', 'Approach'],
  ['around', 'Around green'],
  ['putting', 'Putting'],
];

/** Where a leg stands over the season: its own part of the player's Statistics. A player who left has none to open. */
function gameHref(leg: (typeof SG_LEGS)[number][0], r: ChRoundReview, coach: boolean): string | null {
  if (coach && r.playerFormer) return null;
  const part = leg === 'around' ? 'short' : leg;
  return rebuiltHref(`/golf/dashboard/stats?${coach ? `player=${encodeURIComponent(r.playerId)}&` : ''}tab=game#gm-${part}`, coach ? 'coach' : 'player');
}

/** The scoring bar's segments, best first. A bar holds only what the round has. */
const RESULTS: Array<{ of: string; one: string; many: string; is: string }> = [
  { of: 'Eagle+', one: 'Eagle or better', many: 'Eagles or better', is: 'eagle' },
  { of: 'Birdie', one: 'Birdie', many: 'Birdies', is: 'birdie' },
  { of: 'Par', one: 'Par', many: 'Pars', is: 'par' },
  { of: 'Bogey', one: 'Bogey', many: 'Bogeys', is: 'bogey' },
  { of: 'Double+', one: 'Double or worse', many: 'Doubles or worse', is: 'double' },
];

/**
 * The round's strokes gained: the total, then the four legs as bars either side of zero on a scale the round sets (its
 * longest leg, at least 1). Under them, how the holes were scored and every hole that cost a stroke. A round
 * posted without shots has no strokes gained, and says so in one line.
 */
function StrokesCard({ review: r, coach, usual, whose, waiting, onRetry, retrying }: { review: ChRoundReview; coach: boolean; usual: ChUsualFigures | null; whose: string; waiting: boolean; onRetry: () => void; retrying: boolean }) {
  const sg = shownStrokesGained(r.strokesGained);
  const baseline = sgBaseline(r.tour);
  const scale = sg ? Math.max(1, ...SG_LEGS.flatMap(([k]) => [Math.abs(sg[k] ?? 0), Math.abs(usual?.sg[k] ?? 0)])) : 1;
  const hasUsual = SG_LEGS.some(([k]) => usual?.sg[k] != null);
  const dearest = sg ? SG_LEGS.reduce((a, b) => ((sg[b[0]] ?? 0) < (sg[a[0]] ?? 0) ? b : a)) : null;
  const season = dearest && (sg?.[dearest[0]] ?? 0) <= -0.05 ? gameHref(dearest[0], r, coach) : null;
  const tone = (v: number | null) => ' ' + changeTone(v, false, 1);
  const results = useMemo(() => {
    const counts = distribution(r.holes);
    return RESULTS.map((k) => ({ ...k, count: counts.find((d) => d.label === k.of)?.count ?? 0 })).filter((k) => k.count > 0);
  }, [r.holes]);
  return (
    <Tile
      className="ch-rv-tile ch-rv-sg"
      title={coach ? 'Where the strokes went' : <span id="ch-rv-sg-h">Strokes gained</span>}
      action={
        sg && (
          <p className="ch-rv-sg__tot">
            <span className="ch-sr-only">Total </span>
            <b key={r.id} className="ch-num">
              <DigitRoll value={formatSigned(sg.total)} />
            </b>
          </p>
        )
      }
    >
      {sg ? (
        <>
          <p className="ch-rv-sub">{[`Against ${baseline.noun}`, r.holesPlayed === 9 ? '9 holes' : null].filter(Boolean).join(', ')}</p>
          {r.tourError && (
            <InlineNotice
              code="CH-11217"
              title="Which Tour this is measured against didn’t load"
              body="The strokes gained numbers are the round’s own; only the baseline’s name is missing. Try again."
              onRetry={onRetry}
              retrying={retrying}
            />
          )}
          <dl className="ch-rv-sg__legs">
            {SG_LEGS.map(([k, label]) => {
              const v = sg[k];
              const u = usual?.sg[k] ?? null;
              return (
                <div key={k} className="ch-rv-sg__r">
                  <dt>{label}</dt>
                  <dd>
                    <span className="ch-rv-sg__track" aria-hidden="true">
                      {v != null && <i className={'ch-rv-sg__v' + tone(v)} style={{ [v >= 0 ? 'left' : 'right']: '50%', width: `${sgShare(v, scale) * 50}%` }} />}
                      <i className="ch-rv-sg__z" />
                      {u != null && <i className="ch-rv-usual" style={{ left: `${50 + Math.sign(u) * sgShare(u, scale) * 50}%` }} />}
                    </span>
                    <b className="ch-num">
                      {formatSigned(v)}
                      {u != null && <span className="ch-sr-only">{`, usually ${formatSigned(u)}`}</span>}
                    </b>
                  </dd>
                </div>
              );
            })}
          </dl>
          <UsualKey usual={hasUsual ? usual : null} whose={whose} waiting={waiting} />
        </>
      ) : (
        <p className="ch-rv-nosg" data-ch-code="CH-11313">
          No strokes gained for this round. It is worked out from shots tracked hole by hole.
        </p>
      )}
      {results.length > 0 && !r.holesError && (
        <div className="ch-rv-dist">
          <span className="ch-rv-dist__b" aria-hidden="true">
            {results.map((k) => (
              <i key={k.of} className={`is-${k.is}`} style={{ '--ch-rv-p': k.count } as CSSProperties} />
            ))}
          </span>
          <ul className="ch-rv-dist__k" aria-label="Scoring distribution">
            {results.map((k) => (
              <li key={k.of}>
                <i className={`is-${k.is}`} aria-hidden="true" />
                <b className="ch-num">{k.count}</b> {k.count === 1 ? k.one : k.many}
              </li>
            ))}
          </ul>
        </div>
      )}
      {season && dearest && (
        <Link data-ctl="CTL-P011-275" href={season} className="ch-rv-go is-foot">
          <span>{`${dearest[1]} cost the most`}</span>
          <b>
            {`${whose} season`}
            <Icon icon={ChevronRight} size={16} />
          </b>
        </Link>
      )}
    </Tile>
  );
}

const COUNT_WORD = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];

function PuttingCard({ review: r, usual }: { review: ChRoundReview; /** Only where the masthead has no room for it. */ usual: ChUsualFigures | null }) {
  const split = puttSplit(r.holes);
  const threes = split?.three ?? 0;
  const sub = r.putts == null ? null : [plural(r.putts, 'putt'), threes > 0 ? `${COUNT_WORD[threes] ?? threes} ${pluralWord(threes, 'three-putt')}` : null].filter(Boolean).join(', ');
  return (
    <Tile title="Putting" className="ch-rv-tile ch-rv-pic">
      {sub && <p className="ch-rv-sub ch-num">{sub}</p>}
      {r.putts != null && usual?.putts != null && <p className="ch-rv-tousual is-line ch-num">{`Usually ${formatFixed(usual.putts, 1)}`}</p>}
      <PuttingViz holes={r.holes} />
    </Tile>
  );
}

function TeeToGreenCard({ review: r, usual }: { review: ChRoundReview; /** Only where the masthead has no room for it. */ usual: ChUsualFigures | null }) {
  const usually = [r.fairways && usual?.fairways != null ? `${formatFixed(usual.fairways * r.fairways.of, 1)} fairways` : null, r.greens && usual?.greens != null ? `${formatFixed(usual.greens * r.greens.of, 1)} greens` : null].filter(Boolean).join(', ');
  const approach = approachFinish(r.holes);
  const misses = teeMisses(r.holes);
  const sides = [misses.left ? `${misses.left} left` : null, misses.right ? `${misses.right} right` : null, misses.other ? `${misses.other} with no side recorded` : null].filter(Boolean).join(', ');
  return (
    <Tile title="Tee to green" className="ch-rv-tile ch-rv-pic">
      {(r.fairways || r.greens) && (
        <p className="ch-rv-sub ch-num">
          {r.fairways && `${r.fairways.hit} of ${r.fairways.of} fairways`}
          {r.fairways && r.greens && ', '}
          {r.greens && (
            <>
              {r.greens.hit} of {r.greens.of} <StatTerm label="Greens in regulation">greens</StatTerm>
            </>
          )}
        </p>
      )}
      {usually && <p className="ch-rv-tousual is-line ch-num">{`Usually ${usually}`}</p>}
      <TeeToGreen holes={r.holes} />
      {((misses.left > 0 || misses.right > 0) || approach) && (
        <dl className="ch-rv-facts ch-num">
          {(misses.left > 0 || misses.right > 0) && (
            <div>
              <dt>Fairways missed</dt>
              <dd>{sides}</dd>
            </div>
          )}
          {approach && (
            <div>
              <dt>Approaches on the green</dt>
              <dd>
                {Math.round(approach.avg)} ft away on average
                <small>
                  {approach.best} ft the closest, on hole {holeLabel(approach.hole, r.nineStart)}. {plural(approach.n, 'shot')}
                </small>
              </dd>
            </div>
          )}
        </dl>
      )}
    </Tile>
  );
}

/** What CoachHelm and the player wrote. */
function WordsCard({ review: r, recap, pending, coach, holesScored }: { review: ChRoundReview; recap: string | null; pending: boolean; coach: boolean; holesScored: number }) {
  return (
    <Tile title="In words" className="ch-rv-tile ch-rv-words">
      {pending ? (
        <div className="ch-rv-recap is-waiting" data-testid="debrief-pending">
          <SkelLine line={24} bar={12} width="92%" />
          <SkelLine line={24} bar={12} width="96%" />
          <SkelLine line={24} bar={12} width="64%" />
        </div>
      ) : r.debrief ? (
        <RoundDebrief debrief={r.debrief} />
      ) : (
        recap && (
          <section className="ch-rv-recap" aria-label="Round recap">
            <p className="ch-rv-sub ch-num">
              Written by CoachHelm{holesScored > 0 && ` from ${holesScored} ${pluralWord(holesScored, 'hole')}`}
            </p>
            <p className="ch-rv-recap__t">{recap}</p>
          </section>
        )
      )}
      {r.notes && (
        <section className="ch-rv-own" aria-labelledby="ch-rv-notes-h">
          <h3 id="ch-rv-notes-h">{r.playerName ? `${r.playerName.split(' ')[0]}’s notes` : coach ? 'The player’s notes' : 'Your notes'}</h3>
          <p>{r.notes}</p>
        </section>
      )}
    </Tile>
  );
}

/** A round posted as a total has no card to say its nines and counts, so the ones it has stand here. One nobody recorded is left out. */
function TotalFigures({ review: r }: { review: ChRoundReview }) {
  const nine = (label: string, n: ChRoundReview['front']) => (n.score == null ? [] : [[label, String(n.score), n.toPar == null ? '' : formatToPar(n.toPar)] as const]);
  const count = (label: string, c: ChRoundReview['greens']) => (c ? [[label, `${c.hit}/${c.of}`, `${Math.round((c.hit / c.of) * 100)}%`] as const] : []);
  const figs = [
    ...nine('Front 9', r.front),
    ...(r.holesPlayed === 18 ? nine('Back 9', r.back) : []),
    ...(r.putts == null ? [] : [['Putts', String(r.putts), `${formatFixed(r.putts / r.holesPlayed, 1)} / hole`] as const]),
    ...count('Fairways', r.fairways),
    ...count('Greens', r.greens),
  ];
  const tees = [r.tee, r.teeFacts].filter(Boolean).join(', ');
  if (!tees && figs.length === 0) return null;
  return (
    <section className="ch-tile ch-rv-tile ch-rv-figcard" aria-label="Totals">
      {tees && <p className="ch-rv-sub ch-num">{tees}</p>}
      {figs.length > 0 && (
        <dl className="ch-rv-figs">
          {figs.map(([k, v, note]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd className="ch-num">{v}</dd>
              {note && <dd className="ch-num">{note}</dd>}
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

/** Session storage sends no change events within a tab; the note is read once per render. */
const noSubscribe = () => () => {};

/** Where "Why?" goes: the read on the player's own Deep dive, when the Deep dive is rebuilt for them. */
export function debriefWhyHref(readId: string): string | null {
  return rebuiltHref(`/golf/dashboard/coachhelm?view=deep-dive&insight=${encodeURIComponent(readId)}`, 'player');
}

/**
 * CoachHelm's 30-second debrief on the player's own round (chs-30; supercharge 04 example 9, layout 3): the one number that moved
 * against their own average, the top open read and what this round did to it, the round's counted facts, and one next step. It
 * stands where the recap stood; each line the data cannot say is left out (`round-debrief-shape.ts`).
 */
function RoundDebrief({ debrief: d }: { debrief: ChDebrief }) {
  const why = d.read ? debriefWhyHref(d.read.id) : null;
  return (
    <section className="ch-rv-recap ch-rv-debrief" aria-label="Round debrief">
      <dl className="ch-rv-debrief__l">
        {d.moved && (
          <div>
            <dt>Moved</dt>
            <dd>
              {/* H13: the tone is never the only signal; a word says which way it moved. */}
              <b className={'ch-num is-' + d.moved.tone}>
                {d.moved.value}
                <span className="ch-rv-debrief__dir">{d.moved.tone === 'gain' ? ', better than usual.' : ', worse than usual.'}</span>
              </b>{' '}
              {d.moved.line}
            </dd>
          </div>
        )}
        {d.read && (
          <div>
            <dt>Your read</dt>
            <dd>
              <b>{d.read.title}</b>
              {d.read.change ? ` ${d.read.change}` : null}
            </dd>
          </div>
        )}
        {d.facts && (
          <div>
            <dt>The round</dt>
            <dd className="ch-num">{d.facts}</dd>
          </div>
        )}
        {d.next && (
          <div>
            <dt>Next</dt>
            <dd>{d.next}</dd>
          </div>
        )}
      </dl>
      {why && (
        <Link data-ctl="CTL-P011-039" href={why} className="ch-rv-debrief__why">
          Why?
          <Icon icon={ChevronRight} size={14} />
        </Link>
      )}
    </section>
  );
}

/**
 * What the other round drawn as the best here is to this one (RND-C26): it leaves this round out, so when this round beat or tied it
 * the words say so instead of naming a best that isn't.
 */
export function bestHereWord(best: { score: number; earlier: boolean }, score: number | null): string {
  if (score == null || score > best.score) return 'Best here';
  if (score === best.score) return 'Equals best here';
  return best.earlier ? 'Previous best' : 'Next best here';
}

/**
 * A round's review (P011; approved design A, 31 Dec 2026). The player sees their own round; a coach sees a player's round.
 * One green masthead holds the round's name, its score and its running line; the scorecard joins it, and the chosen hole,
 * the strokes gained, the two short games of the round and its words follow in cards. A phone reads them in one column, in
 * the order each role needs them; a desk stands them two abreast.
 */
export function RoundReview({
  review: given,
  history: historyIn,
  debrief: debriefIn,
  typeEdit = null,
  initialHole = null,
  fromRounds = false,
  fromHome = false,
}: {
  review: ChRoundReview;
  /** P-7 stage 3, streamed by the server after the review (it never rejects); a fixture puts it in `review.history` instead. */
  history?: PromiseLike<ChReviewHistory | null>;
  /** CoachHelm's debrief, streamed the same way (RND-C28); a fixture puts it in `review.debrief` instead. */
  debrief?: PromiseLike<ChDebrief | null>;
  typeEdit?: ChReviewTypeEdit | null;
  /** P-7: `?hole=`, a hole to open on. */ initialHole?: number | null;
  /** `?from=rounds`, Team rounds' own link: the server knows where Back goes, so it is right on the first paint and after a reload. */
  fromRounds?: boolean;
  /** `?from=home`, Home's round links: Back is named Home and steps back there (audit 2026-11-18: it said Stats). */
  fromHome?: boolean;
}) {
  const masthead = useRef<HTMLElement>(null);
  const justSubmitted = useJustSubmitted();
  const arriving = useArrivalGlide(masthead, justSubmitted);
  // A save reads the page again, and both streams with it: what this round's last ones said stays until the new ones land.
  const roundId = given.id;
  const [streamed, setStreamed] = useState<{ of: string; history: ChReviewHistory | null } | null>(null);
  useEffect(() => {
    if (!historyIn) return;
    let live = true;
    // A stream cut off in the browser is the same as a failed read: no history, said once below (GAP-S-27).
    const land = (history: ChReviewHistory | null) => {
      if (!live) return;
      arriving();
      setStreamed({ of: roundId, history });
    };
    Promise.resolve(historyIn).then(land, () => land(HISTORY_FAILED));
    return () => {
      live = false;
    };
  }, [historyIn, arriving, roundId]);
  const [debriefed, setDebriefed] = useState<{ of: string; debrief: ChDebrief | null } | null>(null);
  useEffect(() => {
    if (!debriefIn) return;
    let live = true;
    // A stream cut off in the browser is no debrief: the recap stands in its place, as when there is nothing to say.
    Promise.resolve(debriefIn).then(
      (debrief) => live && setDebriefed({ of: roundId, debrief }),
      () => live && setDebriefed({ of: roundId, debrief: null }),
    );
    return () => {
      live = false;
    };
  }, [debriefIn, roundId]);
  const debriefHere = debriefed?.of === roundId ? debriefed.debrief : null;
  // Until it is known whether there is a debrief, neither it nor the recap is drawn, so one never replaces the other on screen.
  const debriefPending = !!debriefIn && debriefed?.of !== roundId && !given.debrief;
  const review = useMemo(
    () => ({ ...given, ...(streamed?.of === roundId ? { history: streamed.history } : {}), ...(debriefHere ? { debrief: debriefHere } : {}) }),
    [given, streamed, roundId, debriefHere],
  );
  const phone = useChPhone();
  const reduced = useChReducedMotion();
  const { refresh, refreshing } = useRefresh();
  const r = review;
  // Only a hole the player picked is kept; until then the review opens on the first hole over par of what it has. A card that
  // arrives after a retry therefore opens there, not on the hole 1 an empty card defaulted to.
  const [picked, setPicked] = useState<number | null>(() => (initialHole != null && review.holes.some((h) => h.n === initialHole) ? initialHole : null));
  // Which way the last move went, so the hole's shots slide in from that side.
  const [holeDir, setHoleDir] = useState<1 | -1>(1);
  const sel = picked ?? firstHole(r.holes);
  const pick = (n: number) => {
    setHoleDir(n >= sel ? 1 : -1);
    setPicked(n);
  };
  const coach = isCoachView(r);
  const hole = r.holes.find((h) => h.n === sel) ?? r.holes[0] ?? null;
  // The stored recap, or the one written now for a completed round that has none (useRoundRecap, as the Fairway page
  // does); then D13: less any sentence its own figures contradict (recap-check.ts).
  // With the debrief drawn in its place (chs-30), no recap is asked for.
  const recapText = useRoundRecap(r.id, r.recap, r.recapPending === true && !r.debrief && !debriefPending);
  // The round's CoachHelm review, written once on open when it has none (as the Fairway review page did). Asked after
  // the recap, so the recap the page draws is not queued behind it.
  useCoachHelmReview(r.id, r.playerId, r.coachHelmPending === true);
  const recap = useMemo(() => checkedRecap({ ...r, recap: recapText }), [r, recapText]);
  // A round posted as a total has no holes to count; a card that didn't load still had them.
  const holesScored = r.holes.filter((h) => h.score != null).length || (r.holesError ? r.holesPlayed : 0);
  // A coach who opened this round from Team rounds goes back there, as a player goes back to the library. The note is in
  // session storage: read during render on the client (an in-app open, the only way a note exists), so the back label is
  // right before the first paint (visual pass 2026-10-28; it was set after mount and swapped "Stats" for "Rounds" in
  // view). A server render reads no note, which is why Team rounds also says so in its link (`fromRounds`): a reload's
  // server render and its hydration then agree, and "Stats" is never painted.
  const fromList = useSyncExternalStore(
    noSubscribe,
    () => fromRounds || openedFromLibrary(r.id),
    () => fromRounds,
  );
  const back = fromHome ? { label: 'Home', href: '/golf/dashboard' } : coach && fromList ? { label: 'Rounds', href: '/golf/dashboard/rounds' } : reviewBack(r);
  const insight = useMemo(() => headline(r), [r]);
  const points = useMemo(() => flow(r.holes), [r.holes]);
  // P-7: the stretch that turned the round, drawn on the arc and said in its note.
  // A posted round keeps no start hole, so the holes run in number order. A nine-hole round is stored 1 to 9 whichever nine
  // was played, so it names no stretch (P-7 4.1.2): its numbers may not be the card's.
  const turning = useMemo(() => (r.holesPlayed === 9 ? null : turningStretch(points)), [points, r.holesPlayed]);
  // P-7 4.5.2: another round under this one: the average here or the best here, each past its floor; the viewer's choice
  // is kept on this device (`ch.rv.compare`).
  const ghosts = r.history?.ghosts ?? null;
  const ghostOptions = useMemo(() => {
    const out: Array<{ value: 'none' | 'average' | 'best'; label: string }> = [{ value: 'none', label: 'None' }];
    if (ghosts?.average) out.push({ value: 'average', label: 'Average here' });
    if (ghosts?.best) out.push({ value: 'best', label: bestHereWord(ghosts.best, r.score) });
    return out;
  }, [ghosts, r.score]);
  const [ghostPref, setGhostPref] = useState<'none' | 'average' | 'best'>('none');
  useEffect(() => {
    try {
      const v = window.localStorage.getItem('ch.rv.compare');
      if (v === 'average' || v === 'best') setGhostPref(v);
    } catch {
      /* no storage: None */
    }
  }, []);
  const ghostChoice = ghostOptions.some((o) => o.value === ghostPref) ? ghostPref : 'none';
  const chooseGhost = (v: 'none' | 'average' | 'best') => {
    haptic('select');
    arriving(false); // On iPhone the line that names the other round makes the masthead taller.
    setGhostPref(v);
    try {
      window.localStorage.setItem('ch.rv.compare', v);
    } catch {
      /* the choice holds for this visit */
    }
  };
  const ghostLine =
    ghostChoice === 'average' && ghosts?.average
      ? { cum: ghosts.average, spoken: 'average here', legend: null }
      : ghostChoice === 'best' && ghosts?.best
        ? { cum: ghosts.best.cum, spoken: bestHereWord(ghosts.best, r.score).toLowerCase(), legend: `${bestHereWord(ghosts.best, r.score)}, ${ghosts.best.score} on ${shortDate(ghosts.best.date)}` }
        : null;
  const says = useMemo(
    () => saysFigures({ holes: r.holes, startHole: null, usual: r.history?.usual ?? null, nine: r.holesPlayed === 9, who: coach ? (r.playerName?.split(' ')[0] ?? null) : null }),
    [r.holes, r.history, r.holesPlayed, r.playerName, coach],
  );
  // Rule 8: Back steps back in history when the page it names is the one before this, so that page returns with its search and its
  // place; otherwise (a deep link, a round opened again from its course's history) it goes to the address.
  const goBack = useBackTo(back.href);
  const former = !r.playerName && r.playerFormer ? FORMER_MEMBER : null;
  const player = r.playerName ?? former;
  const title = (coach && player) || r.course;
  const dayLine = [shortDate(r.date), r.type ? TYPE_LABEL[r.type].toLowerCase() : null, r.holesPlayed === 9 ? '9 holes' : null].filter(Boolean).join(', ');
  const step = (d: -1 | 1) => {
    const next = r.holes[r.holes.findIndex((h) => h.n === hole?.n) + d];
    if (!next) return;
    haptic('select');
    setHoleDir(d);
    setPicked(next.n);
  };
  const card = hasCard(r);
  const model = useCardModel(r);
  const inApp = useChInApp();
  const main = useRef<HTMLElement>(null);
  const [sharing, setSharing] = useState(false);
  const [more, setMore] = useState(false);
  const [typing, setTyping] = useState(false);
  const share = useCallback(() => setSharing(true), []);
  const print = useCallback(() => window.print(), []);
  const pickKey = (n: number) => {
    const to = r.holes[n - 1];
    if (to) pick(to.n);
  };
  useDeskKeys({ root: main, holes: card ? r.holes.length : undefined, chosen: r.holes.findIndex((h) => h.n === hole?.n) + 1 || null, onHole: pickKey });

  // What there is to keep: a picture or a print needs a score or the holes, and a card whose holes didn't load isn't the round's card.
  const keeps = !r.holesError && (r.score != null || card);
  const actions = <RoundActions phone={phone} keeps={keeps} onShare={share} onPrint={inApp ? null : print} typeEdit={typeEdit} onMore={() => setMore(true)} onChangeType={() => setTyping(true)} />;
  const level = r.toPar === 0;
  // While the history is on its way the switch and the usual's own lines stand where the loading page drew them, so the page below doesn't move.
  const waitsHistory = !!historyIn && streamed?.of !== roundId && !given.history && r.holesPlayed !== 9;
  const usual = r.history?.figures ?? null;
  const whose = coach ? (r.playerName ? `${r.playerName.split(' ')[0]}’s` : 'Their') : 'Your';
  const against = r.score != null && usual?.score != null ? againstUsual(r.score, usual.score, coach ? 'their' : 'your').words : null;
  const lead = {
    value: r.score == null ? NO_DATA : String(r.score),
    line: r.score == null ? 'Score not recorded' : r.toPar == null ? (r.holesPlayed === 9 ? '9 holes' : '') : r.holesPlayed === 9 ? `${level ? 'Level par' : formatToPar(r.toPar)}, 9 holes` : level ? 'Level par' : `${formatToPar(r.toPar)} to par`,
    note: r.score == null && !card ? undefined : !r.holesError && r.holes.length === 0 ? 'Posted as a total' : ((r.holesError ? null : insight) ?? ([r.tee, r.teeFacts].filter(Boolean).join(', ') || undefined)),
  };
  const drawn = points.length >= 2;
  const ghostSwitch = (size: 'desk' | 'phone' | 'bar') => (
    <Segmented on="green" block={size === 'phone'} label="Draw under this round" value={ghostChoice} onChange={chooseGhost} options={ghostOptions} />
  );
  const under = drawn && waitsHistory ? (
    <WaitingUnder phone={phone} />
  ) : drawn && ghostOptions.length > 1 && (
    <>
      {ghostLine?.legend && <span className="ch-rv-under is-legend ch-num">{ghostLine.legend}</span>}
      {!phone && (
        <span className="ch-rv-under" aria-hidden="true">
          Draw under this round
        </span>
      )}
      {ghostSwitch(phone ? 'phone' : 'desk')}
    </>
  );
  const line = drawn && (
    <ScoreFlow
      on="green"
      holes={r.holes}
      outScore={r.front.score}
      outToPar={r.front.toPar}
      inScore={r.back.score}
      inToPar={r.back.toPar}
      selected={sel}
      turning={turning}
      ghost={ghostLine}
      onPick={(n, via) => {
        pick(n);
        // From the keyboard the slider keeps focus and the page stays put; the card below follows the value.
        if (via === 'key') return;
        haptic('select');
        chScrollIntoView(document.getElementById('ch-rz-card'), reduced); // A-11: instant when motion is off
      }}
    />
  );

  // The reads that failed. One says so in its own card; two or more share one notice and one Try again.
  const details = r.teeError || r.playerError || r.correctionsError;
  const lost = [
    details && { part: 'Some details of this round', code: 'CH-11216', title: 'Some details of this round didn’t load', body: missingDetails(r) },
    // The history read failed (GAP-S-27): the records, the usual and the earlier plays are left out, and the review says so.
    r.history?.failed && { part: 'History', code: 'CH-11290', title: 'History didn’t load', body: 'Records and past rounds are left out. This round’s own figures are unaffected. Try again.' },
    r.holesError && { part: 'the scorecard', code: 'CH-11204', title: 'The scorecard didn’t load', body: 'The round’s totals are right; the hole-by-hole card is missing. Try again.' },
  ].filter((n): n is { part: string; code: string; title: string; body: string } => !!n);
  const notices = lost.length > 0 && (
    <div className="ch-tile ch-rv-lost">
      {lost.length > 1 && <PageRefreshNotice parts={lost.map((n) => n.part)} />}
      {lost.map((n) => (
        <InlineNotice key={n.code} code={n.code} title={n.title} body={n.body} onRetry={refresh} retrying={refreshing} covered={lost.length > 1} />
      ))}
    </div>
  );

  const first = r.playerName?.split(' ')[0] ?? null;
  // The player's card fades out by itself when its last request is taken back; the coach's half beside the note goes at once.
  const fixes = r.corrections?.length && (!coach || shownCorrections(r.corrections).length > 0) ? <RoundCorrections corrections={r.corrections} viewer={typeEdit?.viewer ?? null} holes={r.holes} playerFirst={first} /> : null;
  const canWrite = coach && !r.playerFormer;
  const note = canWrite || r.coachNote || r.coachNoteError ? <CoachNote roundId={r.id} note={r.coachNote} error={r.coachNoteError} canWrite={canWrite} playerFirst={first} /> : null;
  const scorecard = card && (
    <SectionBoundary surface="rounds.review.card" label="The scorecard" code="CH-11203">
      <RoundCard review={r} model={model} phone={phone} just={justSubmitted} sel={sel} onPick={pick} />
    </SectionBoundary>
  );
  const holeCard = card && hole && (
    <SectionBoundary surface="rounds.review.hole" label="This hole" code="CH-11203">
      <HoleCard
        hole={hole}
        nineStart={r.nineStart}
        first={hole.n === r.holes[0]?.n}
        last={hole.n === r.holes[r.holes.length - 1]?.n}
        dir={holeDir}
        phone={phone}
        shotsError={r.shotsError}
        bare={r.holes.every((h) => h.shots.length === 0)}
        onStep={step}
        onRetry={refresh}
        retrying={refreshing}
        correct={typeEdit?.viewer === 'player' && r.correctable ? { roundId: r.id, waits: !!r.correctionWaits } : null}
        before={(() => {
          const b = r.history?.hereBefore[hole.n];
          const c = r.history?.course;
          if (!b || !c) return null;
          return { ...b, who: coach ? (r.playerName?.split(' ')[0] ?? null) : null, href: rebuiltHref(courseHref(c.key, { hole: hole.n, ...(coach ? { player: r.playerId } : {}) }), coach ? 'coach' : 'player') };
        })()}
      />
    </SectionBoundary>
  );
  const openHole = (n: number) => {
    pick(n);
    chScrollIntoView(document.getElementById('ch-rz-card'), reduced); // A-11: instant when motion is off
  };
  const decidedCard = card && (
    <SectionBoundary surface="rounds.review.decided" label="What decided it" code="CH-11203">
      <DecidedCard key={r.id} review={r} onHole={openHole} />
    </SectionBoundary>
  );
  const byPar = card && (
    <SectionBoundary surface="rounds.review.byPar" label="By par" code="CH-11203">
      <ByParCard review={r} usual={usual} whose={whose} waiting={waitsHistory} />
    </SectionBoundary>
  );
  const around = card && (
    <SectionBoundary surface="rounds.review.around" label="Around the green" code="CH-11203">
      <AroundGreenCard key={r.id} review={r} usual={usual} onHole={openHole} />
    </SectionBoundary>
  );
  const here = r.history?.played && (
    <SectionBoundary surface="rounds.review.here" label="Rounds here" code="CH-11203">
      <RoundsHereCard review={r} course={r.history.course} played={r.history.played} coach={coach} phone={phone} />
    </SectionBoundary>
  );
  const strokes = (card || r.holesError || r.strokesGained?.total != null) && (
    <SectionBoundary surface="rounds.review.strokesGained" label="Strokes gained" code="CH-11203">
      <StrokesCard
        review={r}
        coach={coach}
        usual={usual}
        whose={whose}
        waiting={waitsHistory}
        onRetry={refresh}
        retrying={refreshing}
      />
    </SectionBoundary>
  );
  const tee = card && <TeeToGreenCard review={r} usual={phone ? usual : null} />;
  const putts = card && <PuttingCard review={r} usual={phone ? usual : null} />;
  const saying = card && says.length > 0 && <RoundSays figures={says} />;
  const words = (debriefPending || r.debrief || recap || r.notes) && <WordsCard review={r} recap={recap} pending={debriefPending} coach={coach} holesScored={holesScored} />;
  const empty = !card && !r.holesError && (
    <>
      {r.score == null ? (
        <EmptyState code="CH-11305" size="page" next="none" icon={Flag} title="Score not recorded" body="The hole-by-hole picture needs holes posted with their scores." />
      ) : (
        <EmptyState code="CH-11305" size="page" next="none" icon={Flag} title="Posted as a total" body="This round was posted with its score only, so there’s no hole-by-hole card or shots to show." />
      )}
      <TotalFigures review={r} />
    </>
  );
  // What the reader can be halfway through typing, a coach's note and a player's hole correction, keeps its place in the tree
  // from phone to desk, so turning an iPad or resizing the window never drops it. The boxes around it lie flat instead.
  const playerCols = (
    <div key="cols" className={phone || !card ? 'ch-rv-flat' : 'ch-rv-cols'}>
      <div>
        {holeCard}
        {!phone && tee}
        {!phone && around}
      </div>
      <div>
        {strokes}
        {byPar}
        {phone && tee}
        {phone && around}
        {putts}
      </div>
    </div>
  );
  const aside = (left: ReactNode, right: ReactNode) => (left && right ? <div className="ch-rv-pair">{[<div key="l">{left}</div>, <div key="r">{right}</div>]}</div> : left || right);

  return (
    <main ref={main} className={'ch-rv' + (phone ? ' is-phone' : '')} aria-labelledby="ch-rv-title">
      {phone && <PhoneTop heading={false} title={<RoundsBarTitle rest="Round" title={title} head={masthead} />} back={{ label: fromHome ? 'Home' : coach && !fromList && !r.playerFormer ? 'Stats' : 'Rounds', onBack: () => goBack() }} />}
      <RoundsHead
        headRef={masthead}
        titleId="ch-rv-title"
        travel
        back={{ label: back.label, href: back.href, onBack: goBack }}
        title={coach && player ? player : <CourseLink data-ctl="CTL-P011-041" review={r} coach={coach} />}
        sub={
          <>
            <span className="ch-rv-day">
              {coach && player && <CourseLink data-ctl="CTL-P011-247" review={r} coach={coach} />}
              <span>{dayLine}</span>
            </span>
            <RecordChips marks={r.history?.records ?? []} earned={justSubmitted} />
            <FirstHere review={r} />
          </>
        }
        actions={actions}
        lead={{
          ...lead,
          line: (
            <>
              {lead.line}
              {(against || (waitsHistory && r.score != null)) && <span className="ch-rv-vs ch-num">{against ? ` ${against.charAt(0).toUpperCase()}${against.slice(1)}` : '\u00a0'}</span>}
            </>
          ),
        }}
        figures={!phone && card ? headFigures(r, usual, waitsHistory) : undefined}
        chart={line || undefined}
        view={under || undefined}
        joined={!coach && card && lost.length === 0}
      />
      {notices}
      {coach && (fixes || note) && (
        <div className={!phone && fixes && note ? 'ch-rv-pair' : 'ch-rv-flat'}>
          <div>{fixes}</div>
          <div>{note}</div>
        </div>
      )}
      {phone ? (
        <>
          {!coach && note}
          {!coach && fixes}
          {empty}
          {coach && decidedCard}
          {coach && strokes}
          {scorecard}
          {!coach && decidedCard}
          {coach ? holeCard : playerCols}
          {coach && byPar}
          {coach && putts}
          {coach && tee}
          {coach && around}
          {here}
          {saying}
          {words}
        </>
      ) : (
        <>
          {empty}
          {scorecard}
          {!coach && note}
          {!coach && fixes}
          {decidedCard}
          {!coach ? (
            playerCols
          ) : card ? (
            <div className="ch-rv-cols">
              <div>
                {strokes}
                {byPar}
                {putts}
              </div>
              <div>
                {holeCard}
                {tee}
                {around}
              </div>
            </div>
          ) : (
            strokes
          )}
          {here}
          {aside(words, saying)}
        </>
      )}
      {!card && keeps && (
        <div className="ch-rprint-keep ch-rcard-wrap is-paper">
          <PrintOnly m={model} />
        </div>
      )}
      <DeskBar head={masthead} title={title} figure={lead.value} action={under && !waitsHistory ? ghostSwitch('bar') : undefined} />
      <ShareCard open={sharing} onClose={() => setSharing(false)} model={model} dateIso={r.date} />
      {typeEdit && <RoundMenuSheets roundId={r.id} title={r.course} line={[player, shortDate(r.date)].filter(Boolean).join(', ')} onShare={keeps ? share : null} typeEdit={typeEdit} more={more} typing={typing} onMore={setMore} onTyping={setTyping} />}
    </main>
  );
}
