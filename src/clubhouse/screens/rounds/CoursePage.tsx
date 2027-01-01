'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState, useTransition, type ReactNode } from 'react';
import { ChevronRight, Plus } from 'lucide-react';
import { avgToPar, coachDraft, shortDate, type ChCourseHistory } from '../../data/course-page-shape';
import type { ChLibraryRound } from '../../data/rounds-shape';
import type { ChCoursePageNames } from '../../data/same-course';
import { useBackTo } from '../../lib/back-to';
import { formatFixed, formatToPar, toParWords } from '../../lib/format';
import { haptic } from '../../lib/haptics';
import { firstName } from '../../lib/names';
import { plural } from '../../lib/plural';
import { useChReducedMotion } from '../../lib/reduced-motion';
import { chScrollIntoView } from '../../lib/smooth-scroll';
import { useRefresh } from '../../lib/use-refresh';
import { useChPhone } from '../../lib/use-phone';
import { PhoneTop } from '../../shell/phone-chrome';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { NoData } from '../../ui/NoData';
import { InlineNotice } from '../../ui/Notices';
import { SectionBoundary, SectionGroup, SectionGroupNotice } from '../../ui/SectionBoundary';
import { Segmented } from '../../ui/Segmented';
import { messagesPrefillHref } from '../messages/prefill';
import { SwapFade } from './course-motion';
import { CourseArc } from './CourseArc';
import { CourseBestCard } from './CourseBestCard';
import { CourseCosts } from './CourseCosts';
import { CourseNames } from './CourseNames';
import { CourseNext } from './CourseNext';
import { CourseParts } from './CourseParts';
import { CourseScores } from './CourseScores';
import { DeskBar, useDeskKeys } from './frame/DeskBar';
import { RoundsBarTitle, RoundsHead, type HeadFigure, type RoundsHeadProps } from './frame/RoundsHead';
import { ScorePlate } from './frame/ScorePlate';
import { HoleBars } from './HoleBars';
import { firstHole, HoleMap, shownHoles } from './HoleMap';
import { HowItPlays } from './HowItPlays';
import { MessagePlayer } from './MessagePlayer';
import { PieceCard } from './PieceCard';
import { RoundsHere } from './RoundsHere';

/**
 * P-7 4.2 to 4.4: one player's history at one course (design A, 31 Dec 2026). The green masthead says where they stand and
 * draws every hole. Under it the page leads with the holes that cost the most and why, beside the chosen hole (1 Jan 2027):
 * the player's "what do I do differently here", the coach's "what is this course taking". Then the best of every hole as one
 * card, and the evidence: scores over time, each part of the game, the round as it usually runs, how the course plays, and
 * every round. The bars, the costly holes, the card, the hole and the chart share one chosen hole.
 */

export const COURSE_BACK = '/golf/dashboard/rounds';
const reviewHref = (id: string) => `/golf/dashboard/rounds/${id}`;
/** The facts of one line, joined as a sentence would: "Oct 24, +2". */
const commas = (line: string) => line.split(' · ').join(', ');

/** "6 rounds here since Oct 2025, 3 practice": the Rounds figure and what it says under it, in the lead's own line. */
function roundsFact(h: ChCourseHistory): string {
  const f = h.figures.find((x) => x.label === 'Rounds');
  const here = `${plural(Number(f?.value ?? h.rounds.length), 'round')} here`;
  const [first, ...rest] = f?.sub ? f.sub.split(' · ') : [];
  if (!first) return here;
  return [first.startsWith('Since ') ? `${here} since ${first.slice('Since '.length)}` : `${here}, ${first}`, ...rest].join(', ');
}

/** The masthead's number: the average here, or the one score there is. */
function leadOf(h: ChCourseHistory): NonNullable<RoundsHeadProps['lead']> {
  const f = h.hero.figure;
  if (f.kind === 'average') {
    return {
      value: formatFixed(f.value, 1),
      countTo: f.value,
      line: f.toPar == null ? 'Average' : `${avgToPar(f.toPar)} a round`,
      note: f.early == null ? roundsFact(h) : `Early read, ${roundsFact(h)}`,
    };
  }
  const toPar = h.figures.find((x) => x.label === 'Last time')?.toPar;
  const when = f.nine ? 'last nine' : 'last time';
  return {
    value: String(f.value),
    line: toPar == null ? when.replace('l', 'L') : `${formatToPar(toPar)} ${when}`,
    note: h.rounds.length === 1 ? `${shortDate(f.date)}, the only round here` : `${shortDate(f.date)}, ${roundsFact(h)}`,
  };
}

/** Best, Last time and Putts. One round here is its best and its last, so it is said once. */
function figuresOf(h: ChCourseHistory): HeadFigure[] {
  const only = h.figures.find((f) => f.label === 'Only round');
  return h.figures
    .filter((f) => f.label !== 'Rounds' && !(only && f.label === 'Last time' && f.roundId === only.roundId))
    .map((f) => ({
      label: f.label,
      value: f.value ?? <NoData label={f.sub} />,
      // How many rounds an average is from is said only when it isn't all of them: the title has that number.
      note: commas(f.sub).replace(`a round, ${plural(h.rounds.length, 'round')}`, 'a round'),
      href: f.roundId ? reviewHref(f.roundId) : undefined,
    }));
}

export function CoursePage({ history: h, playerName, playerId, initialHole, names }: { history: ChCourseHistory; playerName: string | null; playerId: string | null; initialHole: number | null; names?: ChCoursePageNames }) {
  const coach = playerId != null;
  const who = coach ? (playerName ?? 'This player') : null;
  // Said short in the cards. A name that didn't load is said whole: "This player’s rounds here", never "This’s".
  const short = playerName && who ? firstName(playerName) : who;
  const router = useRouter();
  const reduced = useChReducedMotion();
  const phone = useChPhone();
  const onBack = useBackTo(COURSE_BACK);
  const page = useRef<HTMLElement>(null);
  const head = useRef<HTMLElement>(null);
  const holes = shownHoles(h.holes);
  const [asked, setHole] = useState<number>(() => initialHole ?? firstHole(holes));
  // Always a hole that is drawn: a back-nine hole asked of a nine-hole card (?hole=14, or a window that holds only the
  // front nine) falls back to the first, so the bars, the card, the chart and the address all mean the same one.
  const hole = holes.length && !holes.some((x) => x.n === asked) ? holes[0]!.n : asked;
  useDeskKeys({ root: page, holes: holes.length || undefined, chosen: hole, onHole: setHole });
  // A stretch row picks its first hole and brings its card into view (M13).
  const toHole = (n: number) => {
    haptic('select');
    setHole(n);
    chScrollIntoView(document.getElementById('ch-hmap-h'), reduced);
  };
  // The cards dim while the other window's rounds are on their way, so its key never stands over the old numbers unsaid.
  const [loading, startLoading] = useTransition();
  // The window the toggle shows, kept here so a press answers at once; it follows the page's window when the page lands.
  const [seenWindow, setSeenWindow] = useState(h.window);
  const [pickedWindow, setPickedWindow] = useState(h.window);
  if (seenWindow !== h.window) {
    setSeenWindow(h.window);
    setPickedWindow(h.window);
  }
  // The window is the server's (`?w=season`): the page asks again, keeping the player and the hole.
  const setWindow = (w: 'all' | 'season') => {
    haptic('select');
    setPickedWindow(w);
    const q = new URLSearchParams();
    if (playerId) q.set('player', playerId);
    if (w === 'season') q.set('w', 'season');
    q.set('hole', String(hole));
    startLoading(() => router.replace(`?${q.toString()}`, { scroll: false }));
  };

  const lead = leadOf(h);
  const title = who ?? h.name;
  const count = h.hero.kicker.split(' · ').at(-1)!;
  // The place's first fact is the city, unless the course has none: then it is the tees, which the rounds below say.
  const place = h.hero.place?.split(' · ')[0] ?? null;
  const city = place && !h.rounds.some((r) => r.tee && place.startsWith(r.tee)) ? place : null;
  // P-7 6.4: the coach's way to the player, a prefilled message they send from Messages.
  const message = coach && playerId ? messagesPrefillHref({ players: [playerId], draft: coachDraft(h), title: h.name }) : null;
  const action = message ? (
    <MessagePlayer who={who!} message={message} phone={phone} />
  ) : !coach && h.courseId ? (
    <Button data-ctl="CTL-P011-021" variant="primary" leftIcon={Plus} href={`/golf/dashboard/rounds/new?course=${h.courseId}`}>
      Start a round here
    </Button>
  ) : undefined;

  const last = h.lastTime && (
    <SectionBoundary key="last" surface="rounds.course.last" label="Last time" code="CH-11291">
      <LastTime t={h.lastTime} round={h.rounds.find((r) => r.id === h.lastTime!.id) ?? null} who={short} />
    </SectionBoundary>
  );
  const card = holes.length ? (
    <SectionBoundary key="hole" surface="rounds.course.holes" label="Hole by hole" code="CH-11291">
      <HoleMap holes={holes} selected={hole} onSelect={setHole} coverage={h.coverage} sample={h.holeRounds} who={who} told={!!h.costs?.holes.some((x) => x.n === hole)} />
    </SectionBoundary>
  ) : (
    <NoHoles key="hole" failed={h.holesError} who={short} />
  );
  const arc = h.arc && (
    <SectionBoundary key="arc" surface="rounds.course.arc" label="The round here" code="CH-11291">
      <CourseArc arc={h.arc} lines={h.arcLines} selected={hole} onSelect={setHole} />
    </SectionBoundary>
  );
  const plays = (
    <SectionBoundary key="plays" surface="rounds.course.plays" label="How it plays" code="CH-11291">
      <HowItPlays data={h.howItPlays} who={short} onHole={toHole} />
    </SectionBoundary>
  );
  const roundsTitle = short ? `${short}’s rounds here` : 'Your rounds here';
  const rounds = (
    <SectionBoundary key="rounds" surface="rounds.course.rounds" label={roundsTitle} code="CH-11291">
      <RoundsHere rounds={h.rounds} cards={h.cards} title={roundsTitle} />
    </SectionBoundary>
  );
  // On a desk the hole's card is near what chose it; on the phone the choice takes the reader to it.
  const choose = (n: number) => {
    if (phone) return toHole(n);
    haptic('select');
    setHole(n);
  };
  const costs = h.costs && (
    <SectionBoundary key="costs" surface="rounds.course.costs" label="Where the shots go" code="CH-11291">
      <CourseCosts
        costs={h.costs}
        holes={holes}
        selected={hole}
        onHole={choose}
      />
    </SectionBoundary>
  );
  const best = h.bestCard && (
    <SectionBoundary surface="rounds.course.best" label="Best on every hole" code="CH-11291">
      <CourseBestCard
        card={h.bestCard}
        selected={hole}
        who={short}
        onSelect={choose}
      />
    </SectionBoundary>
  );
  const scores = h.scores && (
    <SectionBoundary key="scores" surface="rounds.course.scores" label="Scores here" code="CH-11291">
      <CourseScores scores={h.scores} />
    </SectionBoundary>
  );
  const parts = h.parts && (
    <SectionBoundary key="parts" surface="rounds.course.parts" label="Strokes gained here" code="CH-11291">
      <CourseParts parts={h.parts} statsHref={coach ? `/golf/dashboard/stats?player=${playerId}` : '/golf/dashboard/stats'} />
    </SectionBoundary>
  );
  // The cards are written in the order they are read, on the phone too, so VoiceOver and Tab follow the eye. What was written
  // last time stands beside the hole when no hole stands out yet.
  const top: ReactNode[] = costs ? [costs, card] : [card, last ?? arc];
  const lastLater = costs ? last : null;
  const arcLater = costs || last ? arc : null;
  const hasPlays = h.howItPlays.rows.length > 0 || h.howItPlays.sample != null;
  const below = [scores, parts, lastLater, arcLater, hasPlays ? plays : null].filter(Boolean);
  // Two columns of about one height: the tall charts on the left, the shorter cards on the right.
  const left: ReactNode[] = [scores, arcLater].filter(Boolean);
  const right: ReactNode[] = [lastLater, parts, hasPlays ? plays : null].filter(Boolean);

  // GAP-S-10: each part of the course page is its own section, so one that crashes leaves the rest; two or more are said
  // once under the masthead (CH-1210).
  return (
    <SectionGroup>
      <main ref={page} className="ch-ch" data-canopy="" aria-labelledby="ch-ch-title">
        <PhoneTop heading={false} title={<RoundsBarTitle rest="Course" title={title} head={head} />} back={{ label: 'Rounds', onBack }} />
        <SectionBoundary surface="rounds.course.figures" label="The figures" code="CH-11291">
          <RoundsHead
            titleId="ch-ch-title"
            headRef={head}
            layout="wide"
            title={title}
            sub={[who ? h.name : city, count].filter(Boolean).join(', ')}
            back={{ label: 'Rounds', href: COURSE_BACK, onBack }}
            actions={action}
            view={
              h.windows ? (
                <div className="ch-br-seg">
                  <Segmented
                    on="green"
                    label="Which rounds"
                    value={pickedWindow}
                    onChange={setWindow}
                    options={[
                      { value: 'all', label: 'All time' },
                      { value: 'season', label: 'This season' },
                    ]}
                  />
                </div>
              ) : undefined
            }
            lead={lead}
            figures={figuresOf(h)}
            chart={
              holes.length ? (
                // Its own section inside the masthead: bars that crash leave the title and the way back.
                <SectionBoundary surface="rounds.course.bars" label="Hole by hole" code="CH-11291">
                  <HoleBars holes={holes} selected={hole} onSelect={setHole} set={h.window} />
                </SectionBoundary>
              ) : undefined
            }
          />
        </SectionBoundary>
        <DeskBar head={head} title={title} sub={who ? h.name : undefined} figure={lead.value} action={action} />
        <SectionGroupNotice />
        <div className="ch-ch-body" aria-busy={loading || undefined}>
          {h.next && <CourseNext next={h.next} />}
          <div className={`ch-ch-pair${top.filter(Boolean).length < 2 ? ' is-one' : ''}`}>{top}</div>
          {best}
          {phone || !left.length || !right.length ? (
            below.length > 0 && <div className="ch-ch-col">{below}</div>
          ) : (
            <div className="ch-ch-cols">
              <div className="ch-ch-col">{left}</div>
              <div className="ch-ch-col">{right}</div>
            </div>
          )}
          {rounds}
        </div>
        {names && short && (names.offer || names.joined.length > 0) && (
          <SectionBoundary surface="rounds.course.names" label="Course names" code="CH-11291">
            <CourseNames names={names} who={short} />
          </SectionBoundary>
        )}
      </main>
    </SectionGroup>
  );
}

/** Its score at the head, its notes, and the way to it along the foot. */
function LastTime({ t, round, who }: { t: NonNullable<ChCourseHistory['lastTime']>; round: ChLibraryRound | null; who: string | null }) {
  // The line's own facts, without the score the card prints beside its title; what kind of round it was reads on in lower case.
  const facts = t.line.split(' · ').filter((x) => x !== String(round?.score));
  const line = facts.map((x) => (/^(Practice|Tournament|Qualifier)$/.test(x) ? x.toLowerCase() : x)).join(', ');
  return (
    <PieceCard
      className="ch-ch-last"
      title="Last time here"
      sub={line}
      action={
        round && (
          <div className="ch-ch-last__s">
            <b className="ch-num">{round.score}</b> {round.toPar != null && <ScorePlate toPar={round.toPar} text={formatToPar(round.toPar)} label={toParWords(round.toPar)} />}
          </div>
        )
      }
      foot={
        <Link data-ctl="CTL-P011-022" className="ch-ch-foot" href={reviewHref(t.id)}>
          Open the round <Icon icon={ChevronRight} size={16} />
        </Link>
      }
    >
      {t.note && <Note label={who ? `${who}’s note` : 'Your note'} quiet={!t.coachNote} text={t.note} />}
      {t.coachNote && <Note label="Coach’s note" text={t.coachNote} />}
    </PieceCard>
  );
}

/** One note. `quiet`: the only one and the page's own player's, so its label is for a screen reader. */
function Note({ label, text, quiet = false }: { label: string; text: string; quiet?: boolean }) {
  const [all, setAll] = useState(false);
  const long = text.length > 220;
  // M12 (audit 2026-11-15, MOT-15): "Show all" sets the note's height at once and the text fades back in over the quick beat.
  return (
    <div className="ch-ch-note">
      <h3 className={quiet ? 'ch-sr-only' : 'ch-ch-note__l'}>{label}</h3>
      <SwapFade swap={all}>
        <p className={long && !all ? 'is-clamped' : undefined}>{text}</p>
      </SwapFade>
      {long && (
        <button data-ctl="CTL-P011-023" type="button" className="ch-ch-textbtn" aria-expanded={all} onClick={() => setAll((v) => !v)}>
          {all ? 'Show less' : 'Show all'}
        </button>
      )}
    </div>
  );
}

/** CH-11333 in its two kinds: the holes' own read failed, with its Try again (I-20), or no round here has them yet. */
function NoHoles({ failed, who }: { failed: boolean; who: string | null }) {
  const { refresh, refreshing } = useRefresh();
  if (failed)
    return (
      <div className="ch-tile ch-ch-none">
        <InlineNotice code="CH-11333" title="The holes didn’t load" body={`The rest of ${who ? `${who}’s` : 'your'} history here is still right. Try again.`} onRetry={refresh} retrying={refreshing} />
      </div>
    );
  return (
    <section className="ch-tile ch-ch-none is-empty" data-ch-code="CH-11333" aria-labelledby="ch-hmap-h">
      <svg className="ch-ch-none__art" viewBox="0 0 240 90" aria-hidden="true">
        <path className="is-far" d="M96 90C126 66 156 44 194 44c20 0 34 8 46 16v30z" />
        <path className="is-near" d="M0 62c34-6 58 0 92 10s88 10 148 6v4a8 8 0 0 1-8 8H8a8 8 0 0 1-8-8z" />
        <path className="is-lip" d="M0 62c34-6 58 0 92 10s88 10 148 6" />
        <path className="is-shot" d="M44 50C82 2 146-2 184 32" />
        <circle className="is-ball" cx="38" cy="56" r="4.5" />
        <ellipse className="is-cup" cx="194" cy="47" rx="11" ry="2.6" />
        <path className="is-pin" d="M194 46V8" />
        <path className="is-flag" d="M195 9l18 7-18 7z" />
      </svg>
      <h2 id="ch-hmap-h">Needs 2 rounds with hole scores</h2>
      <p>Hole scores come from rounds entered hole by hole.</p>
    </section>
  );
}
