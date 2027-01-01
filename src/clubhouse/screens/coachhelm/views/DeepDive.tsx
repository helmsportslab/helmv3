'use client';

import { splitSentences } from '@/lib/utils/sentences';
import { AnimatePresence } from 'motion/react';
import { ChevronRight, Compass, Flag, Lightbulb, MapPin, MessageSquare, Plus, Ruler, Target, TrendingDown, TrendingUp } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { closesTo } from '../../../data/coachhelm-read-shape';
import { clearedShown, DIVE_AREAS, diveLately, diveParts, divePlans, diveWorth, type ChDeepDive, type ChDiveArea, type ChDeepInsight, type ChDiveAgainst, type ChDiveCleared, type ChDiveRound, type ChDiveTheme, type ChDiveTone, type ChDiveWhere } from '../../../data/coachhelm-dive-shape';
import type { ChCorrectionAnswer } from '../../../data/coachhelm-engine-shape';
import { SNOOZE_CHECKPOINTS } from '@/lib/coachhelm/v3/corrections/types';
import { meaningfulReason, readLines, writeUpFor } from '../../../data/coachhelm-read-shape';
import { PLAYER_HELM_DEVELOPMENT_HREF, PLAYER_VOICE, type ChViewLoad, type ChViewVoice } from '../../../data/coachhelm-views-shape';
import { useChSessionState } from '../../../lib/session-state';
import { useChPhone } from '../../../lib/use-phone';
import { useChReducedMotion } from '../../../lib/reduced-motion';
import { rebuiltHref } from '../../../shell/nav';
import { PhoneScreen } from '../../../shell/PhoneScreen';
import { usePhoneStackHistory } from '../../../shell/phone-chrome';
import { BrassSeat, Meter, StatFigure, type SeatIcon } from '../../../ui/Brass';
import { Button } from '../../../ui/Button';
import { Icon } from '../../../ui/Icon';
import { PageRefreshNotice, RefreshNotice } from '../../../ui/RefreshNotice';
import { NoData } from '../../../ui/NoData';
import { PhoneBar } from '../../../ui/PhoneBar';
import { SectionBoundary } from '../../../ui/SectionBoundary';
import { EmptyState } from '../../../ui/States';
import { Tile } from '../../../ui/Tile';
import { BoardPartial, Evidence, FocusActions, useFocusActions, type ChFocusActions } from '../parts';
import { LIVE_COACHHELM_WRITES, type ChCoachHelmWrites } from '../writes';
import { coachHelmLinks } from '../links';
import { useHydrated } from '../use-hydrated';
import { useKeptReads } from './dive-kept';
import { Figures, minusesIn } from './Figures';
import { HelmOff, PlayerHelmFrame } from './Frame';
import { SerifText } from '../../../ui/SerifText';
import { EngineState, WhyAudit } from '../EngineState';
import { CorrectionChips, ReadLater } from '../Corrections';
import { plural } from '../../../lib/plural';

/** A sentence ends in its stop: a generator's line without one gets a full stop (P013 D6). */
export const sentence = (t: string): string => (/[.!?…”"’)]$/.test(t.trim()) ? t.trim() : `${t.trim()}.`);

/**
 * The write-up without the drill, when the read's Next line draws it (P013 D6): a sentence that opens with the drill's first three words is
 * the drill again. Nothing else is touched; with no drill, or no such sentence, the write-up is as written.
 */
export function withoutDrill(why: string, drill: string | null | undefined): string | null {
  const head = (t: string) => t.toLowerCase().replace(/[^a-z0-9\s-]/g, '').split(/\s+/).filter(Boolean).slice(0, 3).join(' ');
  const key = drill ? head(drill) : '';
  if (!key) return why;
  const kept = splitSentences(why).filter((s) => head(s) !== key);
  return kept.join(' ').trim() || null;
}

/** Each part of the game's own glyph, on its card in the list and on a read's head. */
const AREA_ICON: Record<ChDiveArea, SeatIcon> = { tee: 'tee', approach: 'target', around: 'chip', putting: 'putt', scoring: 'flag' };

/** The most reads a list holds and still counts as short. */
const SHORT_LIST = 6;

const NO_READS: readonly ChDeepInsight[] = [];

/** The page's context line is its scope, one line on a phone (#2902); the first card says how many reads there are. */
const LINE = 'Reads from your posted rounds';

/** Where a read's plan rows go: the player's Development, or on a coach's page the player's Development on Stats (spec A). */
const developmentHref = (voice: ChViewVoice = PLAYER_VOICE) =>
  voice.role === 'coach' ? rebuiltHref(`/golf/dashboard/stats?player=${encodeURIComponent(voice.playerId)}&tab=dev`, 'coach') : rebuiltHref(PLAYER_HELM_DEVELOPMENT_HREF, 'player');

/**
 * The page's own words for whose page it is (spec A): the player's, as they always were, or a coach's about the player by first name.
 * The engine's words go through `speak` in the loader; these are the screen's.
 */
function wordsFor(voice: ChViewVoice) {
  if (voice.role !== 'coach') {
    return {
      scores: 'Your scores in the rounds below',
      removed: 'They may be rounds you have since removed.',
      stats: 'your stats',
      trends: { title: 'Your category trends didn’t load', part: 'your category trends' },
      plans: { title: 'Your focus areas and goals didn’t load', part: 'your focus areas and goals' },
      noPlan: 'This read is not part of a focus area or a goal yet. Development is where you turn one into a plan.',
      label: 'Your deep dive',
      list: 'Your insights',
      inPlan: 'In your plan',
    };
  }
  const f = voice.first;
  return {
    scores: `${f}’s scores in the rounds below`,
    removed: `They may be rounds ${f} has since removed.`,
    stats: `${f}’s stats`,
    trends: { title: 'The category trends didn’t load', part: 'the category trends' },
    plans: { title: `${f}’s focus areas and goals didn’t load`, part: `${f}’s focus areas and goals` },
    noPlan: 'This read is not part of a focus area or a goal yet. Assign it above, or open Development.',
    label: `${f}’s deep dive`,
    list: `${f}’s insights`,
    inPlan: 'In a plan',
  };
}

/**
 * The rounds' scores as columns from par, oldest to newest, each to par per 18 holes: par is the brass line, over it stands above and under
 * hangs below, the newest is the solid one. Its figures are on the columns and its days under them, so nothing is carried by colour.
 */
function Strip({ rounds }: { rounds: readonly ChDiveRound[] }) {
  const list = rounds.filter((r) => r.toPar18 != null).reverse();
  const v = list.map((r) => Math.round(r.toPar18 as number));
  const up = Math.max(0, ...v);
  const down = Math.max(0, ...v.map((n) => -n));
  const all = up + down || 1;
  return (
    <div className="ch-hd-strip__chart" role="img" aria-label={`To par per 18 holes, oldest to newest: ${list.map((r, i) => `${r.date} ${inWords(v[i]!)}`).join(', ')}.`}>
      <ol aria-hidden="true" style={{ gridTemplateRows: `${Math.max(up, all * 0.02)}fr ${Math.max(down, all * 0.02)}fr` }}>
        {list.map((r, i) => {
          const n = v[i]!;
          return (
            <li key={r.id} className={(n < 0 ? 'is-under' : 'is-over') + (i === list.length - 1 ? ' is-last' : '')}>
              <span className="ch-hd-strip__up">{n >= 0 && <i style={{ height: up ? `${(n / up) * 100}%` : 0 }}><b className="ch-num">{toPar(n)}</b></i>}</span>
              <span className="ch-hd-strip__dn">{n < 0 && <i style={{ height: `${(-n / down) * 100}%` }}><b className="ch-num">{toPar(n)}</b></i>}</span>
            </li>
          );
        })}
      </ol>
      <p aria-hidden="true" className="ch-num">
        {list.map((r, i) => (
          <span key={r.id} className={i === 0 || i === list.length - 1 ? 'is-end' : undefined}>
            {r.date}
          </span>
        ))}
      </p>
    </div>
  );
}

const toPar = (v: number) => (Math.round(v) === 0 ? 'E' : (v > 0 ? '+' : '−') + Math.abs(Math.round(v)));
const inWords = (n: number) => (n === 0 ? 'even' : n > 0 ? `${n} over` : `${-n} under`);

const paint = (t: ChDiveTone) => 'is-' + t;

/** One part of the evidence under a read, a card with its icon in the brass seat. */
function Section({ id, title, icon, half = false, aside, children, code }: { id: string; title: string; icon: SeatIcon; /** Shares its row with the next half where the read has room for two. */ half?: boolean; aside?: string; children: React.ReactNode; code?: string }) {
  return (
    <section className={'ch-hd-sec' + (half ? ' is-half' : '')} aria-labelledby={id} data-ch-code={code}>
      <div className="ch-hd-sec__h">
        <BrassSeat icon={icon} />
        <h3 id={id}>{title}</h3>
        {aside && <span className="ch-num">{aside}</span>}
      </div>
      {children}
    </section>
  );
}

function Trend({ i, theme, themesFailed, covered = false, voice = PLAYER_VOICE }: { i: ChDeepInsight; theme: ChDiveTheme | undefined; themesFailed: boolean; covered?: boolean; voice?: ChViewVoice }) {
  const w = wordsFor(voice);
  const strip = i.rounds.strip;
  const first = strip[0];
  const last = strip[strip.length - 1];
  const stripTone: ChDiveTone = first == null || last == null || Math.round(first) === Math.round(last) ? 'plain' : last < first ? 'good' : 'warn';
  const trend = theme?.trend ?? null;
  const any = !!(i.movement || i.outcome || trend || strip.length > 0);
  return (
    <Section id={`${i.base.id}-trend`} title="How it has moved" icon={TrendingUp} half>
      {themesFailed && <RefreshNotice code="CH-13283" title={w.trends.title} body="The rest of this read is below. The trend for the category is missing for now. Try again." covered={covered} />}
      {any ? (
        <ul className="ch-hd-tr">
          {i.movement && (
            <li className={paint(i.movement.tone)}>
              <span className="ch-hd-tr__k">Since it was first seen</span>
              <b className="ch-num">{i.movement.text}</b>
            </li>
          )}
          {i.outcome && (
            <li className={paint(i.outcome.tone)}>
              <span className="ch-hd-tr__k">Result</span>
              <b>
                {i.outcome.word}
                {i.outcome.when ? <span className="ch-num"> · measured {i.outcome.when}</span> : null}
              </b>
            </li>
          )}
          {trend && (
            <li className={paint(trend.tone)}>
              <span className="ch-hd-tr__k">{theme?.label} overall</span>
              <b>{trend.word}</b>
              <span className="ch-hd-tr__t ch-num">{trend.text}</span>
            </li>
          )}
          {strip.length > 0 && first != null && last != null && (
            <li className={'ch-hd-strip ' + paint(stripTone)}>
              <span className="ch-hd-tr__k">{w.scores}</span>
              <Strip rounds={i.rounds.list} />
              <span className="ch-hd-strip__c ch-num">
                {toPar(first)} to {toPar(last)} <em>oldest to newest, to par per 18 holes</em>
              </span>
            </li>
          )}
        </ul>
      ) : (
        !themesFailed && (
          <EmptyState
            compact
            code="CH-13383"
            title="No trend yet"
            body="A read needs a few more rounds behind it before it can say which way it is moving, and this one will show it when it can."
          />
        )
      )}
    </Section>
  );
}

function Rounds({ i, failed, covered = false, voice = PLAYER_VOICE }: { i: ChDeepInsight; failed: boolean; covered?: boolean; voice?: ChViewVoice }) {
  const w = wordsFor(voice);
  const { total, list } = i.rounds;
  const aside = total > 0 ? (list.length > 0 && total > list.length ? `Newest ${list.length} of ${total}` : `${plural(total, 'round')}`) : undefined;
  return (
    <Section id={`${i.base.id}-rounds`} title="The rounds behind it" icon="flag" half aside={aside}>
      {failed && total > 0 ? (
        <RefreshNotice code="CH-13281" title="The rounds behind this read didn’t load" body="The read itself is above and is not affected. Try again." covered={covered} />
      ) : list.length > 0 ? (
        <ol className="ch-hd-rounds">
          {list.map((r) => (
            <RoundRow key={r.id} r={r} />
          ))}
        </ol>
      ) : (
        <EmptyState
          compact
          code="CH-13382"
          title={total > 0 ? 'None of the rounds can be listed' : 'No rounds are named'}
          body={
            total > 0
              ? `This read was made from ${plural(total, 'round')}, but none of them can be listed here. ${w.removed}`
              : `This read does not name the rounds it was made from. It uses ${w.stats} over the window above, so there is no list to show.`
          }
        />
      )}
    </Section>
  );
}

function RoundRow({ r }: { r: ChDiveRound }) {
  const tone = r.toPar == null ? 'none' : r.toPar === 'E' ? 'even' : r.toPar.startsWith('−') ? 'under' : 'over';
  const body = (
    <>
      <span className="ch-hd-r__d ch-num">{r.date}</span>
      <span className="ch-hd-r__c">
        {r.course ?? 'Round'}
        {r.nine && <em>9 holes</em>}
      </span>
      <span className="ch-hd-r__s ch-num">{r.score}</span>
      <span className={'ch-hd-r__p ch-num is-' + tone}>{r.toPar ?? '—'}</span>
    </>
  );
  return (
    <li>
      {r.href ? (
        <Link data-ctl="CTL-P013-274" className="ch-hd-r is-link" href={r.href} aria-label={`Review the round on ${r.date}${r.course ? ` at ${r.course}` : ''}`}>
          {body}
          <Icon icon={ChevronRight} size={15} />
        </Link>
      ) : (
        <div className="ch-hd-r">{body}</div>
      )}
    </li>
  );
}

function Why({ i }: { i: ChDeepInsight }) {
  // The cause and its basis are the read's Why line, above (an inferred one is never the player's). Here: what it counted, why the
  // read is as sure as it is (not the generators' stock "sample adequate"), and the generator's own words in full (its first
  // sentence too, which the read's What line now says in numbers).
  const drivers = i.diagnosis?.drivers ?? [];
  const reason = meaningfulReason(i.diagnosis?.reason);
  // A cause this viewer is not shown is not said here either: its sentences leave the write-up with it.
  const told = writeUpFor([i.base.lede, i.base.why].filter(Boolean).join(' '), i.read.why.level !== null);
  const why = told ? withoutDrill(told, i.base.week?.text) : null;
  const box = drivers.length > 0 || !!reason;
  if (!box && !why) return null;
  return (
    <Section id={`${i.base.id}-why`} title="Why CoachHelm thinks so" icon={Lightbulb} half>
      {box && (
        <div className="ch-hd-dx">
          {drivers.length > 0 && (
            <dl className="ch-hd-dx__d">
              {drivers.map((x) => (
                <div key={x.label}>
                  <dt>
                    <Figures text={x.label} />
                  </dt>
                  <dd className="ch-num">
                    {x.value}
                    {x.n != null && <em> · {x.n} counted</em>}
                  </dd>
                </div>
              ))}
            </dl>
          )}
          {reason && <p className="ch-hd-dx__r">{sentence(reason)}</p>}
        </div>
      )}
      {why && (
        <div className="ch-hd-full">
          {box && <span className="ch-hd-full__k">The full write-up</span>}
          <p className="ch-hd-why">
            <Figures text={why} />
          </p>
        </div>
      )}
    </Section>
  );
}

/**
 * Where it happened (chs-38): up to five holes the counted path was recorded on, each with its round's day and course, the hole and
 * the path in shot-type words. Drawn only when the read's evidence stores a counted sequence with example holes this player still
 * has; otherwise the section is left out, never an empty state.
 */
function Where({ id, where }: { id: string; where: ChDiveWhere | null }) {
  if (!where || where.holes.length === 0) return null;
  return (
    <Section id={`${id}-where`} title="Where it happened" icon={MapPin} aside={where.counted ?? undefined} code="CH-13996">
      <ol className="ch-hd-where">
        {where.holes.map((h) => {
          const body = (
            <>
              <span className="ch-hd-where__d ch-num">{h.date}</span>
              <span className="ch-hd-where__b">
                <b>
                  {h.course ?? 'Round'} <span className="ch-num ch-hd-where__h">· hole {h.hole}</span>
                </b>
                <span>
                  <Figures text={h.what} />
                </span>
              </span>
            </>
          );
          return (
            <li key={h.key}>
              {h.href ? (
                <Link data-ctl="CTL-P013-275" className="ch-hd-where__i is-link" href={h.href} aria-label={`Review the round on ${h.date}${h.course ? ` at ${h.course}` : ''}, hole ${h.hole}: ${h.what}`}>
                  {body}
                  <Icon icon={ChevronRight} size={15} />
                </Link>
              ) : (
                <div className="ch-hd-where__i">{body}</div>
              )}
            </li>
          );
        })}
      </ol>
    </Section>
  );
}

/**
 * The read in four lines (P013, the Read): What (the number, its sample, the comparison by name, strokes a round only when the
 * row estimates them, the confidence word), Why (the cause with its basis and counts, or not traced yet), Next (the drill or the
 * row's own action, never the generator's placeholder) and When (the newest round in it, and Out of date when a newer one is not).
 * A hypothesis is marked so it is never read as fact (CH-13982); a read from before the newest round says so (CH-13903).
 */
function Read({ i, tour, voice = PLAYER_VOICE }: { i: ChDeepInsight; tour: string; voice?: ChViewVoice }) {
  const r = i.read;
  // What closing the gap is worth stands on its own plate over these lines, so it is said once.
  const what = readLines(i.closes ? { ...r, what: { ...r.what, strokes: null } } : r, tour, undefined, voice.role).what;
  const n = r.next;
  const cause = i.base.engine?.cause;
  return (
    <dl className="ch-hd-read">
      <div>
        <dt>What</dt>
        <dd className="ch-num"><Figures text={what} /></dd>
      </div>
      <div>
        <dt>Why</dt>
        {cause ? (
          // With the root-cause flag on, the cause state the engine stored says the Why: a counted path, or exactly why it is not
          // traced (a count-down or a data gap). An inferred cause is never the player's (Q3), so theirs reads as not traced.
          <dd className={cause.state === 'counted' ? undefined : 'is-none'} data-ch-code="CH-13993">
            {cause.word}: <Figures text={cause.line} />
          </dd>
        ) : (
          <dd className={r.why.level ? undefined : 'is-none'}>
            {r.why.basis && (
              <span className={'ch-hd-dx__lvl ch-hd-read__lvl is-' + r.why.level} data-ch-code="CH-13982">
                {r.why.basis}
              </span>
            )}
            {r.why.basis && ' '}
            <Figures text={r.why.text} />
          </dd>
        )}
      </div>
      <div>
        <dt>Next</dt>
        <dd className={n.none ? 'is-none' : undefined}>
          {n.drill && (
            <span className="ch-hd-read__drill">
              <Icon icon={Target} size={14} />
              <b>{n.drill}</b>
              {n.meta && <em className="ch-num"> · {n.meta}</em>}
            </span>
          )}
          {n.drill && n.text && ' '}
          {n.text ? <Figures text={sentence(n.text)} /> : n.none}
        </dd>
      </div>
      <div>
        <dt>When</dt>
        <dd className="ch-num">
          {r.when.through ? sentence(r.when.through) : !r.when.stale && '—'}
          {r.when.through && r.when.stale && ' '}
          {r.when.stale && (
            <span className="ch-hd-read__stale" role="note" data-ch-code="CH-13903">
              {r.when.stale}
            </span>
          )}
        </dd>
      </div>
    </dl>
  );
}

function Plan({ i, failed, covered = false, voice = PLAYER_VOICE }: { i: ChDeepInsight; failed: boolean; covered?: boolean; voice?: ChViewVoice }) {
  const href = developmentHref(voice);
  const w = wordsFor(voice);
  const { focus, goal } = i.plan;
  const row = (kind: 'focus' | 'goal', icon: typeof Target, label: string, title: string, word: string, line: string | null, live: boolean) => {
    const body = (
      <>
        <span className="ch-hd-plan__ic" aria-hidden="true">
          <Icon icon={icon} size={16} />
        </span>
        <span className="ch-hd-plan__b">
          <em>{label}</em>
          <b>{title}</b>
          {line && <span className="ch-num">{line}</span>}
        </span>
        <span className={'ch-hd-plan__w' + (live ? ' is-live' : '')}>{word}</span>
        {href && <Icon icon={ChevronRight} size={15} />}
      </>
    );
    return <li key={kind}>{href ? <Link data-ctl="CTL-P013-276" className="ch-hd-plan__i is-link" href={href}>{body}</Link> : <div className="ch-hd-plan__i">{body}</div>}</li>;
  };
  return (
    <Section id={`${i.base.id}-plan`} title="Where this goes" icon={Target}>
      {failed ? (
        <RefreshNotice code="CH-13282" title={w.plans.title} body="Whether this read is part of one is missing for now. The read is not affected. Try again." covered={covered} />
      ) : focus || goal ? (
        <ul className="ch-hd-plan">
          {focus && row('focus', Target, focus.fromThis ? 'Focus area made from this' : 'Focus area on the same stat', focus.title, focus.word, null, focus.live)}
          {goal && row('goal', Flag, goal.fromThis ? 'Goal made from this' : 'Goal on the same stat', goal.title, goal.word, goal.line, goal.word === 'Active')}
        </ul>
      ) : (
        <EmptyState
          compact
          code="CH-13384"
          title="No plan yet"
          body={w.noPlan}
          action={
            href ? (
              <Button data-ctl="CTL-P013-277" variant="secondary" size="sm" href={href} rightIcon={Compass}>
                Open Development
              </Button>
            ) : undefined
          }
        />
      )}
    </Section>
  );
}

/** The answers given on this visit, by read, and how one is kept. */
interface ChAnswersHere {
  of: Readonly<Record<string, ChCorrectionAnswer>>;
  keep: (id: string, a: ChCorrectionAnswer) => void;
}

/** The read's comparison as bars from zero on one scale: the player's own in what it means, the Tour in brass, anyone else plain. */
function Against({ a, tone, who, tour }: { a: ChDiveAgainst; tone: ChDiveTone; who: string; tour: string }) {
  return (
    <div className={'ch-hd-vs' + (tone === 'good' ? ' is-gain' : tone === 'warn' ? ' is-warn' : '')}>
      <ul>
        {a.marks.map((m) => (
          <li key={m.who} className={'is-' + m.who}>
            <span className="ch-hd-vs__k">{m.who === 'you' ? who : m.who === 'tour' ? tour : <Figures text={m.label} />}</span>
            <b className="ch-num">{minusesIn(m.text)}</b>
            <span className="ch-hd-vs__t" aria-hidden="true">
              <i style={{ width: `${m.pct}%` }} />
            </span>
          </li>
        ))}
      </ul>
      {a.better && <p>{a.better === 'higher' ? 'Higher is better.' : 'Lower is better.'}</p>}
    </div>
  );
}

/**
 * One read in full. Re-mounted per insight (key), so each opens at its top. `fa`: a coach's page (spec A) puts the coach's one action
 * row right after the read's head and its four lines (the board's own, `FocusActions`), with Message after Dismiss.
 */
function Dossier({ i, d, voice = PLAYER_VOICE, fa, answers }: { i: ChDeepInsight; d: ChDeepDive; voice?: ChViewVoice; fa?: ChFocusActions; answers: ChAnswersHere }) {
  const b = i.base;
  const tone: ChDiveTone = b.kind === 'strength' ? 'good' : 'warn';
  const w = wordsFor(voice);
  const coach = voice.role === 'coach' ? voice : null;
  const message = coach ? rebuiltHref(`/golf/dashboard/messages?player=${encodeURIComponent(coach.playerId)}`, 'coach') : null;
  // The read's parts that did not load, as its notices draw them: two or more are said once, under the read's head, with one
  // Try again (CH-1209), and each part keeps only its title where it would be (states audit, 2026-10-08).
  const failed = [
    d.themesFailed && w.trends.part,
    d.roundsFailed && i.rounds.total > 0 && 'the rounds behind this read',
    d.plansFailed && w.plans.part,
  ].filter((x): x is string => !!x);
  const covered = failed.length > 1;
  // An answer saved on this visit is newer than the one the page loaded with, so a read opened again still says it.
  const said = answers.of[b.id];
  const loaded = b.engine?.corrections;
  const cx = loaded && said ? { ...loaded, latest: said, laterRounds: said.kind === 'snooze' ? SNOOZE_CHECKPOINTS : null } : loaded;
  const onAnswer = (a: ChCorrectionAnswer) => answers.keep(b.id, a);
  // Show later is the coach's, so a player's own read is never held back here; the state is kept for a coach-drawn dossier.
  const [held, setHeld] = useState<number | null>(cx?.laterRounds ?? null);
  if (held != null && cx) {
    return (
      <article className="ch-hd-dos" aria-labelledby={`${b.id}-t`}>
        <div className="ch-hd-claim">
          <header className="ch-hd-dos__h">
            <div className="ch-hl-focus__k">
              <BrassSeat icon={AREA_ICON[i.area]} />
              <span>{b.category}</span>
            </div>
            <h2 id={`${b.id}-t`} tabIndex={-1}>
              <SerifText text={minusesIn(b.title)} />
            </h2>
          </header>
          <ReadLater rounds={held} />
          <CorrectionChips c={cx} held={held} onHeld={setHeld} onAnswer={onAnswer} />
        </div>
      </article>
    );
  }
  return (
    <article className="ch-hd-dos" aria-labelledby={`${b.id}-t`}>
      <div className="ch-hd-claim">
        <header className="ch-hd-dos__h">
          <div className="ch-hl-focus__k">
            <BrassSeat icon={AREA_ICON[i.area]} />
            <span>{b.category}</span>
            <span className={'ch-hl-pri is-' + i.stance.cls}>{i.stance.word}</span>
          </div>
          <h2 id={`${b.id}-t`} tabIndex={-1}>
            <SerifText text={minusesIn(b.title)} />
          </h2>
          {i.closes && (
            <p className="ch-hd-worth">
              <b className="ch-num">{i.closes.strokes}</b> strokes a round, closing the gap {closesTo(i.closes, coach ? 'coach' : 'player', d.tour)}
            </p>
          )}
          {/* The four lines are what is read first; the parts below are their evidence. */}
          <Read i={i} tour={d.tour} voice={voice} />
        </header>
        {/* A coach's one action row, under the read's lines and outside the read's head: on the phone the head is the green
            feature card, and the row's ghost controls are drawn for the page's paper, not for the card. */}
        {coach && fa && (
          <FocusActions
            fa={fa}
            target={{ playerId: coach.playerId, first: coach.first, ins: b }}
            missing={d.missing}
            where="dive"
            extra={
              message ? (
                <Link data-ctl="CTL-P013-278" className="ch-hd-msg" href={message}>
                  <Icon icon={MessageSquare} size={15} />
                  Message {coach.first}
                </Link>
              ) : undefined
            }
          />
        )}
        {/* What the engine now knows, flush under the read (each part only with its flag on; the cause is the Why line above), and
            "Why do you think so?", the read's audit lines. */}
        <EngineState engine={i.base.engine && { ...i.base.engine, cause: undefined }} />
        <WhyAudit lines={i.base.engine?.audit} />
        {/* The correction chips, under the audit (03 §7.2), only when the loader put them on the read. */}
        {cx && <CorrectionChips c={cx} held={held} onHeld={setHeld} onAnswer={onAnswer} />}
        <PageRefreshNotice parts={failed} />
      </div>

      <div className="ch-hd-parts">
        <Section id={`${b.id}-meas`} title="What was measured" icon={Ruler} half>
          <div className={'ch-hd-meas ' + paint(tone)}>
            <div className="ch-hd-meas__v">
              <b className="ch-num">{minusesIn(i.measured.value)}</b>
              <span>
                <Figures text={i.measured.label} />
              </span>
            </div>
            {i.measured.span && <p className="ch-hd-meas__s ch-num">{i.measured.span}</p>}
          </div>
          {i.against && <Against tour={d.tour} a={i.against} tone={tone} who={coach?.first ?? 'You'} />}
          <Evidence ev={{ ...b.evidence, label: '', ...(i.against ? { gauge: null } : {}) }} who={coach?.first} />
        </Section>

        <Trend i={i} theme={d.themes[i.cat]} themesFailed={d.themesFailed} covered={covered} voice={voice} />
        <Rounds i={i} failed={d.roundsFailed} covered={covered} voice={voice} />
        <Why i={i} />
        <Where id={b.id} where={i.where} />

        <Plan i={i} failed={d.plansFailed} covered={covered} voice={voice} />
      </div>
    </article>
  );
}

/**
 * A read on the ledger: its stance dot, its title, its stance and firmness words, and its number. Picking one is a selection haptic
 * (CH-13780). An out-of-date read keeps its row, its firmness word greyed (design call, States).
 */
function Item({ i, on, onPick, dismissed = false }: { i: ChDeepInsight; on: boolean; onPick: () => void; dismissed?: boolean }) {
  // "1.5 per round" is a figure and what it counts, so its words go under it as a unit does, and the title keeps its width.
  const [, figure, per] = /^(\S+) (per .+)$/.exec(i.base.value) ?? [];
  const amount = minusesIn(figure ?? i.base.value);
  const unit = i.base.valueUnit || per;
  const you = i.against?.marks.find((m) => m.who === 'you');
  const tour = i.against?.marks.find((m) => m.who === 'tour');
  return (
    <li>
      <button data-ctl="CTL-P013-279"
        type="button"
        className={'ch-hd-it is-' + i.stance.cls + (on ? ' is-on' : '')}
        aria-current={on ? 'true' : undefined}
        onClick={() => onPick()}
      >
        <span className="ch-hd-it__d" aria-hidden="true" />
        <span className="ch-hd-it__b">
          <b className="ch-num"><Figures text={i.base.title} /></b>
          <em>
            <span>{dismissed ? 'Dismissed' : i.stance.word}</span>
            {i.firmness && <span className="ch-hd-it__f"> · {i.firmness}</span>}
          </em>
        </span>
        <span className="ch-hd-it__v ch-num">
          {amount}
          {amount && unit && (
            <>
              {' '}
              <small>{unit}</small>
            </>
          )}
        </span>
        <Icon icon={ChevronRight} size={15} />
        {you && tour && (
          // The same two figures the read's own bars draw, so the list already says how far each one is from the Tour.
          <span className="ch-hd-it__m">
            <span aria-hidden="true">
              <Meter value={you.pct} benchmark={tour.pct} label="" />
            </span>
            <small className="ch-num">
              {tour.label} {minusesIn(tour.text)}
            </small>
          </span>
        )}
      </button>
    </li>
  );
}

/** A cleared read, kept in its area as one line (D6): "Cleared Oct 12", what it was about, and the recheck's numbers. */
function ClearedRow({ c, isNew, lead }: { c: ChDiveCleared; isNew: boolean; lead?: React.Ref<HTMLLIElement> }) {
  return (
    <li ref={lead} className={'ch-hd-cl' + (isNew ? ' is-new' : '')} tabIndex={lead ? -1 : undefined}>
      <span className="ch-hd-it__d" aria-hidden="true" />
      <span className="ch-hd-cl__b">
        <b className="ch-num"><Figures text={c.title} /></b>
        <em>{c.word}</em>
        {c.line && <span className="ch-num">{c.line}</span>}
      </span>
    </li>
  );
}

/**
 * The read ledger (chs-35; design call "Player Deep dive"): one flush list grouped by area, in the order a hole is played, each read
 * in the page's own order within its area. Cleared reads stay in their area; the newest three are shown, then "N more cleared".
 */
function Ledger({ list, cleared = [], pickedId, onPick, dismissed }: { list: readonly ChDeepInsight[]; cleared?: readonly ChDiveCleared[]; pickedId: string | null; onPick: (id: string) => void; dismissed?: Readonly<Record<string, true>> }) {
  const [all, setAll] = useState(false);
  const shown = clearedShown(cleared, all);
  const more = cleared.length - shown.size;
  // The rows "N more cleared" brought: they settle in, and the first takes the focus the button leaves behind as it goes.
  const first = clearedShown(cleared, false);
  const isNew = (c: ChDiveCleared) => all && !first.has(c.id);
  const leadRow = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (all) leadRow.current?.focus();
  }, [all]);
  const areas = DIVE_AREAS.map((a) => ({ ...a, reads: list.filter((i) => i.area === a.id), open: list.filter((i) => i.area === a.id && !dismissed?.[i.base.id]).length, done: cleared.filter((c) => c.area === a.id && shown.has(c.id)) })).filter((a) => a.reads.length > 0 || a.done.length > 0);
  const lead = areas.flatMap((a) => a.done).find(isNew)?.id;
  return (
    <>
      {areas.map((a) => (
        <Tile key={a.id} title={a.label} icon={AREA_ICON[a.id]} meta={a.open > 0 ? a.open : undefined} level={3} flush list className="ch-hd-area">
          <ul>
            {a.reads.map((i) => (
              <Item key={i.base.id} i={i} on={i.base.id === pickedId} onPick={() => onPick(i.base.id)} dismissed={!!dismissed?.[i.base.id]} />
            ))}
            {a.done.map((c) => (
              <ClearedRow key={c.id} c={c} isNew={isNew(c)} lead={c.id === lead ? leadRow : undefined} />
            ))}
          </ul>
        </Tile>
      ))}
      {more > 0 && (
        <button data-ctl="CTL-P013-280" type="button" className="ch-hd-more" onClick={() => setAll(true)} data-ch-code="CH-13992">
          <span className="ch-num">{more}</span> more cleared
        </button>
      )}
    </>
  );
}

/**
 * Each part of the game lately: strokes gained a round over the newest rounds (solid) against the ones before (hollow), on one
 * scale with zero as the brass line. The figures are beside the track and the key is under it, so no word ever sits on a mark.
 */
function Lately({ themes, voice }: { themes: ChDeepDive['themes']; voice: ChViewVoice }) {
  const x = diveLately(themes);
  if (!x) return null;
  const whose = voice.role === 'coach' ? `${voice.first}’s` : 'Your';
  const now = x.rounds ? `Last ${x.rounds.now} rounds` : 'Newest rounds';
  const before = x.rounds ? `The ${x.rounds.before} before` : 'The ones before';
  return (
    <Tile title={`${whose} game lately`} icon={TrendingUp} level={3} className="ch-hd-late">
      <p>Strokes gained a round.</p>
      <ul>
        {x.rows.map((r) => (
          <li key={r.id} className={r.tone === 'good' ? 'is-gain' : r.tone === 'warn' ? 'is-loss' : undefined}>
            <span className="ch-hd-late__k">{r.label}</span>
            <b className="ch-num">
              <span className="ch-sr-only">{now}: </span>
              {r.now}
            </b>
            <span className="ch-hd-late__t" aria-hidden="true">
              <i className="ch-hd-late__z" style={{ left: `${x.zeroAt}%` }} />
              <i className="ch-hd-late__l" style={{ left: `${Math.min(r.nowAt, r.beforeAt)}%`, width: `${Math.abs(r.nowAt - r.beforeAt)}%` }} />
              <i className="ch-hd-late__p is-before" style={{ left: `${r.beforeAt}%` }} />
              <i className="ch-hd-late__p" style={{ left: `${r.nowAt}%` }} />
            </span>
            <em>{r.word}</em>
            <span className="ch-hd-late__b ch-num">was {r.before}</span>
          </li>
        ))}
      </ul>
      <p className="ch-hd-late__key" aria-hidden="true">
        <span>
          <i className="ch-hd-late__p" /> {now}
        </span>
        <span>
          <i className="ch-hd-late__p is-before" /> {before}
        </span>
        <span>
          <i className="ch-hd-late__z" /> Zero
        </span>
      </p>
    </Tile>
  );
}

/** What closing each gap is worth, the largest first, each with what it is closed to beside it. A row opens its read. */
function Worth({ list, tour, voice, onPick }: { list: readonly ChDeepInsight[]; tour: string; voice: ChViewVoice; onPick: (id: string) => void }) {
  const rows = diveWorth(list);
  if (rows.length < 2) return null;
  return (
    <Tile title="Worth the most" icon={TrendingDown} level={3} flush list className="ch-hd-area ch-hd-most">
      <p>Strokes a round from closing each gap. They overlap, so they don’t add up.</p>
      <ul>
        {rows.map((r) => (
          <li key={r.id}>
            <button type="button" data-ctl="CTL-P013-390" className="ch-hd-pl" onClick={() => onPick(r.id)}>
              <span className="ch-hd-pl__b">
                <b>
                  <Figures text={r.title} />
                </b>
                <span aria-hidden="true">
                  <Meter value={r.pct} label="" />
                </span>
                <span className="ch-num">
                  <strong>{r.strokes}</strong> {closesTo(r.closes, voice.role === 'coach' ? 'coach' : 'player', tour)}
                </span>
              </span>
              <Icon icon={ChevronRight} size={15} />
            </button>
          </li>
        ))}
      </ul>
    </Tile>
  );
}

/** What is being worked on: each live focus area and goal behind these reads. A row opens the read it came from. */
function InPlan({ d, list, voice, onPick }: { d: ChDeepDive; list: readonly ChDeepInsight[]; voice: ChViewVoice; onPick: (id: string) => void }) {
  const plans = d.plansFailed ? [] : divePlans(list);
  if (plans.length === 0) return null;
  return (
    <Tile title={voice.role === 'coach' ? `In ${voice.first}’s plan` : 'In your plan'} icon={Flag} meta={plans.length} level={3} flush list className="ch-hd-area ch-hd-inplan">
      <ul>
        {plans.map((p) => (
          <li key={p.key}>
            <button type="button" data-ctl="CTL-P013-389" className="ch-hd-pl" onClick={() => onPick(p.read)}>
              <span className="ch-hd-pl__b">
                <b>
                  <Figures text={p.title} />
                </b>
                {p.line && <span className="ch-num">{p.line}</span>}
                <em>
                  {p.kind === 'focus' ? 'Focus area' : 'Goal'} · <span>{p.word}</span>
                </em>
              </span>
              <Icon icon={ChevronRight} size={15} />
            </button>
          </li>
        ))}
      </ul>
    </Tile>
  );
}

/**
 * The list column keeps with the read beside it: a column shorter than the window holds at the top bar, and a taller one
 * scrolls with the page until its last card shows, then holds there. So it never scrolls inside itself and nothing in it is out of reach.
 */
function useColumnHold(on: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!on || !el || typeof ResizeObserver === 'undefined') return;
    const seen = new ResizeObserver(() => el.style.setProperty('--ch-hd-col', `${el.offsetHeight}px`));
    seen.observe(el);
    return () => seen.disconnect();
  }, [on]);
  return ref;
}

/**
 * "CoachHelm has 5 reads on your game, 2 of them in your plan." One sentence; plans that did not load leave the plan clause out, never a
 * zero. `first`: a coach's page about one player (spec A) names the player ("on Jonah's game", "in Jonah's plan").
 */
export function heroLine(d: Pick<ChDeepDive, 'counts' | 'plansFailed'>, first: string | null = null): string {
  const { insights, inPlan } = d.counts;
  const whose = first ? `${first}’s` : 'your';
  const head = `CoachHelm has ${insights === 0 ? 'no open reads' : plural(insights, 'read')} on ${whose} game`;
  if (d.plansFailed || inPlan === 0) return `${head}.`;
  if (insights === 1) return `${head}, and it is in ${whose} plan.`;
  return `${head}, ${inPlan === insights ? 'all' : inPlan} of them in ${whose} plan.`;
}

/**
 * The board: what CoachHelm has found, and the game it found it in. Each part of the game is a column from the Tour's line, in brass:
 * what it costs hangs below, what it gains stands above (Standing's own figures), with its reads under
 * it. A column with reads opens the first of them; the one that costs the most has its figure in brass.
 */
function Hero({ d, list, voice = PLAYER_VOICE, onPick }: { d: ChDeepDive; list: readonly ChDeepInsight[]; voice?: ChViewVoice; onPick: (id: string) => void }) {
  const first = voice.role === 'coach' ? voice.first : null;
  const game = d.game && d.game !== 'failed' ? d.game : null;
  const parts = diveParts(list, game?.rows ?? [], game?.top ?? null);
  const drawn = parts.some((a) => a.sg != null);
  const gains = parts.some((a) => a.gain);
  const tourName = d.tour === 'Tour' ? 'the Tour' : 'the LPGA Tour';
  return (
    <section className={'ch-hd-sum ch-scoreboard ch-br-frame' + (drawn ? '' : ' is-plain')} aria-labelledby="ch-hd-hero-t">
      <div className="ch-hd-sum__w">
        <h2 id="ch-hd-hero-t" className="ch-num">
          {heroLine(d, first)}
        </h2>
        {game && (
          <p>
            Strokes a round against {tourName}
            {game.window === 'season' ? ' this season' : ` on ${first ? 'the' : 'your'} rounds on file`}, and the reads behind each part.
          </p>
        )}
        {d.game === 'failed' && <p>The strokes behind each part didn’t load. The reads are all here.</p>}
        <div className="ch-hd-sum__f ch-br-green">
          <StatFigure label="To work on" value={d.counts.needs} />
          <StatFigure label="Working" value={d.counts.working} />
          {!!d.cleared?.length && <StatFigure label="Cleared" value={d.cleared.length} />}
        </div>
      </div>
      <div className="ch-hd-sum__g">
      {drawn && (
        <span className="ch-hd-sum__t" aria-hidden="true">
          {d.tour}
        </span>
      )}
      <ul className={'ch-hd-game' + (gains ? ' has-gains' : '')} aria-label="Reads by part of the game">
        {parts.map((a) => {
          const body = (
            <>
              {drawn && (
                <span className="ch-hd-game__c" aria-hidden="true">
                  <span className="ch-hd-game__up">{a.gain && <i style={{ height: `${a.pct}%` }} />}</span>
                  <span className="ch-hd-game__dn">{!a.gain && a.sg != null && <i style={{ height: `${a.pct}%` }} />}</span>
                </span>
              )}
              {drawn && <b className="ch-num">{a.sg ?? <NoData label="No strokes gained of its own" />}</b>}
              <span className="ch-hd-game__l">{a.label}</span>
              <span className="ch-hd-game__n ch-num">{a.reads > 0 ? plural(a.reads, 'read') : 'No reads'}</span>
            </>
          );
          const cls = 'ch-hd-game__p' + (a.most ? ' is-most' : '');
          return (
            <li key={a.id}>
              {a.first ? (
                <button type="button" data-ctl="CTL-P013-383" className={cls} onClick={() => onPick(a.first as string)}>
                  {body}
                </button>
              ) : (
                <div className={cls}>{body}</div>
              )}
            </li>
          );
        })}
      </ul>
      </div>
    </section>
  );
}

/**
 * The player's Deep dive (P013, `?view=deep-dive`): the insights the Board draws, each in full. Desktop is a list beside the read; the
 * phone is the list, and a read is a pushed screen that the iOS back swipe pops (CH-13980). `initialId` is the read `?insight=` names,
 * used only if it is one of this player's own (CH-13981). Their own and read-only: there is no coach control, no dismiss and no assign.
 * Each part beside the insights (rounds, plans, category trends) says in place when it did not load; none takes the page down.
 *
 * `voice`: a coach's Deep dive of one player (spec A) is the same page about the player by first name, with the coach's action row
 * under each read (Assign as focus, Dismiss, Message; `writes`, the board's own), an inferred cause marked Likely, not measured, and
 * rounds and plans linking to the coach's screens. The read kept for the tab is kept per player.
 */
export function DeepDive(p: ChDeepDiveProps) {
  // One player's page at a time: another player's is a new page, so nothing done on the first (a dismissed read, an answer) is carried over.
  return <Dive key={p.voice?.role === 'coach' ? p.voice.playerId : 'own'} {...p} />;
}

interface ChDeepDiveProps {
  load: ChViewLoad<ChDeepDive>;
  initialId?: string | null;
  voice?: ChViewVoice;
  writes?: ChCoachHelmWrites;
}

function Dive({ load, initialId = null, voice = PLAYER_VOICE, writes = LIVE_COACHHELM_WRITES }: ChDeepDiveProps) {
  const phone = useChPhone();
  const reduced = useChReducedMotion();
  const coach = voice.role === 'coach' ? voice : null;
  const f = coach?.first;
  const w = wordsFor(voice);
  const startHref = coach ? null : coachHelmLinks.startRound();
  // The coach's writes on a read, held across reads (a read assigned or dismissed here stays so while the coach looks at another).
  const fa = useFocusActions(writes);
  const [answered, setAnswered] = useState<Readonly<Record<string, ChCorrectionAnswer>>>({});
  const answers: ChAnswersHere = { of: answered, keep: (id, a) => setAnswered((m) => ({ ...m, [id]: a })) };
  const dossier = useRef<HTMLDivElement>(null);
  const column = useColumnHold(load.status === 'ready' && !phone);
  const list = useKeptReads(load.status === 'ready' ? load.data.list : NO_READS, (id) => !!fa.dismissed[id] || fa.here('dismiss', id));
  // The read the player opened is kept for this tab with the shell's session state, so a way back to the page (Back, another view and
  // back) returns to it (owner rule 8). `?insight=` is only ever read, from the props the route made from it: nothing here writes the
  // address. A read it names wins over a kept one, as a link must, and is looked up every render, so a first load that failed or came
  // back empty, then answered by Try again, still opens on it.
  const hydrated = useHydrated();
  const [stored, setKept] = useChSessionState<string | null>(coach ? `coachhelm.dive.insight.${coach.playerId}` : 'coachhelm.dive.insight', null);
  const kept = hydrated ? stored : null;
  const [byHand, setByHand] = useState(false);
  const [seenInitial, setSeenInitial] = useState(initialId);
  if (initialId !== seenInitial) {
    setSeenInitial(initialId);
    setByHand(false);
  }
  const named = !byHand && initialId && list.some((i) => i.base.id === initialId) ? initialId : null;
  const picked = named ?? kept;
  const choose = useCallback(
    (id: string | null) => {
      setKept(id);
      setByHand(true);
    },
    [setKept],
  );
  const open = picked ? list.find((i) => i.base.id === picked) : undefined;
  // The read the player had open is no longer on the page (a refresh took it away): what shows is another read, and it says so.
  const gone = picked !== null && !open;
  // On desktop a read is always showing: the one picked, else the first. On the phone nothing is open until one is.
  const shown = open ?? list[0];

  // The open read is a history entry, so the iOS edge swipe and the browser's back close it instead of leaving the page.
  const popTo = useCallback((level: number) => level < 1 && choose(null), [choose]);
  usePhoneStackHistory(phone && open ? 1 : 0, popTo);

  // GAP-H-17: on a desk a pick swaps the read beside the list, so focus goes to the read's title, as a split view's detail takes it;
  // a screen reader then reads the new read rather than nothing. Only on a pick, never on the first draw.
  const [picks, setPicks] = useState(0);
  // The new read's words fade in once per pick; what a later save draws in it (the dismissed notice, CH-13901) takes its place at once.
  const [swap, setSwap] = useState(false);
  useEffect(() => {
    if (picks === 0 || phone) return;
    dossier.current?.querySelector<HTMLElement>('.ch-hd-dos__h h2')?.focus({ preventScroll: true });
  }, [picks, phone]);
  const pick = (id: string) => {
    choose(id);
    setPicks((n) => n + 1);
    setSwap(true);
    if (phone) return;
    // Scrolled down a long read, the next one opens at its top (at once: its words are fading in). A narrow desktop stacks the read
    // under the list: bring it into view.
    // The claim's card, as the read's own box is not drawn when the list is short.
    const claim = dossier.current?.querySelector<HTMLElement>('.ch-hd-claim');
    const above = (claim?.getBoundingClientRect().top ?? 0) < 0;
    claim?.scrollIntoView?.(above ? { block: 'start', behavior: 'auto' } : { block: 'nearest', behavior: reduced ? 'auto' : 'smooth' });
  };

  if (load.status === 'off') {
    return (
      <PlayerHelmFrame view="deep-dive" line={LINE} off voice={voice}>
        <HelmOff reason={load.reason} voice={voice} />
      </PlayerHelmFrame>
    );
  }
  if (load.status === 'failed') {
    return (
      <PlayerHelmFrame view="deep-dive" line={LINE} voice={voice}>
        {/* The whole view failed: Home's page failure, with its own Try again and its own words when offline. */}
        <EmptyState code="CH-13280" tone="danger" size="page" title={f ? `${f}’s insights didn’t load` : 'Your insights didn’t load'} body={f ? 'Nothing is lost. The insights are still saved.' : 'Nothing is lost. Your insights are still saved.'} />
      </PlayerHelmFrame>
    );
  }
  const d = load.data;
  // A short list ends well above a whole read, so the read's last cards run under both columns, and the list's has room for one more.
  const short = list.length <= SHORT_LIST;
  if (list.length === 0) {
    const none = d.rounds === 0;
    return (
      <PlayerHelmFrame view="deep-dive" line={LINE} voice={voice}>
        <div className="ch-br-empty">
          <EmptyState
            code={none ? 'CH-13380' : 'CH-13381'}
            size="page"
            icon={Compass}
            title={none ? (f ? `${f}’s Deep dive starts with a round` : 'Your Deep dive starts with a round') : 'No insight to open yet'}
            body={
              f
                ? none
                  ? `CoachHelm reads ${f}’s rounds for patterns worth time, and each one lands here with its evidence. The first reads follow ${f}’s first round.`
                  : `CoachHelm writes an insight when a pattern in ${f}’s rounds is clear enough to stand behind. None is yet${d.rounds ? `, from the ${plural(d.rounds, 'round')} ${f} has posted` : ''}. It checks again as ${f} posts more.`
                : none
                  ? 'CoachHelm reads your rounds for patterns worth your time, and each one lands here with its evidence. Post a round and the first reads follow.'
                  : `CoachHelm writes an insight when a pattern in your rounds is clear enough to stand behind. None is yet${d.rounds ? `, from the ${plural(d.rounds, 'round')} you have posted` : ''}. It checks again as you post more.`
            }
            {...(startHref
              ? {
                  action: (
                    <Button data-ctl="CTL-P013-281" variant="primary" leftIcon={Plus} href={startHref.href}>
                      {startHref.label}
                    </Button>
                  ),
                }
              : { next: 'none' as const })}
          />
        </div>
        {/* CH-13992: a read cleared at its last check stays listed in its area for two more, even when no open read is left. */}
        {d.cleared && d.cleared.length > 0 && (
          <nav className="ch-hd-list ch-tiles" aria-label="Cleared reads" data-ch-code="CH-13890">
            <Ledger list={[]} cleared={d.cleared} pickedId={null} onPick={() => {}} />
          </nav>
        )}
      </PlayerHelmFrame>
    );
  }

  return (
    <PlayerHelmFrame
      view="deep-dive"
      line={LINE}
      voice={voice}
      covered={phone && !!open}
      after={
        phone ? (
          <AnimatePresence>
            {open && (
              <PhoneScreen key={open.base.id} labelledBy="ch-hd-screen-t" className="ch-hd-screen" code="CH-13980">
                <PhoneBar back={{ label: 'Deep dive', onBack: () => choose(null) }} title={open.base.category} titleId="ch-hd-screen-t" />
                <div className="ch-hd-scroll">
                  <SectionBoundary surface="coachhelm.deep-dive.read" label="This read" code="CH-13204">
                    <Dossier i={open} d={d} voice={voice} fa={fa} answers={answers} />
                  </SectionBoundary>
                </div>
              </PhoneScreen>
            )}
          </AnimatePresence>
        ) : undefined
      }
    >
      <SectionBoundary surface="coachhelm.deep-dive" label={w.label} code="CH-13204">
        {gone && (
          <p className="ch-hl-note" role="status" data-ch-code="CH-13910">
            {f ? `The read that was open is no longer on ${f}’s Deep dive, so ${phone ? 'none is open' : 'this is the first read'}.` : `The read you had open is no longer on your Deep dive, so ${phone ? 'none is open' : 'this is your first read'}.`}
          </p>
        )}
        {/* CH-13208: a read beside the insights failed (the Tour's values, the drills, which are Assigned, how current each is). */}
        {d.missing && <BoardPartial missing={d.missing} what="page" />}
        <Hero d={d} list={list} voice={voice} onPick={pick} />
        <div className={'ch-hd' + (short ? ' is-short' : '')}>
          <div className="ch-hd-side ch-tiles" ref={column}>
            <nav className="ch-hd-list ch-tiles" aria-label={w.list} data-ch-code="CH-13890">
              <Ledger list={list} cleared={d.cleared} pickedId={phone ? null : shown?.base.id ?? null} onPick={pick} dismissed={coach ? fa.dismissed : undefined} />
            </nav>
            {short && <Worth list={list} tour={d.tour} voice={voice} onPick={pick} />}
            <Lately themes={d.themes} voice={voice} />
            <InPlan d={d} list={list} voice={voice} onPick={pick} />
          </div>
          {!phone && shown && (
            <div className="ch-hd-main" ref={dossier} data-ch-swap={swap ? '' : undefined} onAnimationEnd={() => setSwap(false)}>
              <Dossier key={shown.base.id} i={shown} d={d} voice={voice} fa={fa} answers={answers} />
            </div>
          )}
        </div>
      </SectionBoundary>
    </PlayerHelmFrame>
  );
}
