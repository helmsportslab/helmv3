'use client';

import { useChartWidth } from '../../../ui/charts/use-chart-width';
import { Button } from '../../../ui/Button';

import { Avatar } from '../../../ui/Avatar';
import { Badge, type BadgeTone } from '../../../ui/Badge';
import { plural, pluralWord } from '../../../lib/plural';

import Link from 'next/link';
import { Check, ChevronDown, ChevronRight, Eye, Flag, Lock, MessageSquare, Target, Users, X } from 'lucide-react';
import type { ReactNode } from 'react';
import type { ChDeepInsight } from '../../../data/coachhelm-dive-shape';
import { FILE_SG_FLOOR, FILE_SIGN, fileAimLabel, fileAlertLabel, fileAreaLabel, noReadsState, playerKicker, type ChFileCards, type ChFileField, type ChFileIntent, type ChFilePlan, type ChFileProgress, type ChFileSg, type ChFileStage, type ChFileTrack } from '../../../data/coachhelm-file-shape';
import { STILL_LEARNING_WORD } from '@/lib/coachhelm/read-state';
import { stanceOf, type ChInsight } from '../../../data/coachhelm-shape';
import { formatFixed, MINUS } from '../../../lib/format';
import { sgScale, sgShare } from '../../../lib/sg';
import { Icon } from '../../../ui/Icon';
import { RefreshNotice } from '../../../ui/RefreshNotice';
import { lineY } from '../../../ui/charts/Line';
import type { ChFocusActions } from '../parts';
import { sgIsEstimate, sgMixWords } from '../../../data/stats-sg-mix';

export type FileLens = 'coach' | 'player';

const AREA: Record<string, string> = { tee: 'Off the tee', approach: 'Approach', around: 'Around the green', putting: 'Putting', scoring: 'Course and scoring' };

export function CardHead({ title, meta, lock = false, id }: { title: string; meta?: ReactNode; lock?: boolean; id?: string }) {
  return (
    <div className="card__h">
      <h4 id={id}>
        {lock && <Icon icon={Lock} size={16} />}
        {title}
      </h4>
      {meta != null && <small>{meta}</small>}
    </div>
  );
}

const CHIP_TONE: Record<string, BadgeTone> = { gain: 'positive', loss: 'warning', plain: 'neutral', acc: 'accent' };

function cmpCells(i: ChInsight, team: number | null) {
  const c = i.compare;
  const fmt = (v: number | null | undefined) => (v == null ? '—' : `${formatFixed(v, c?.unit === '%' ? 0 : Math.abs(v) < 10 ? 1 : 0)}${c?.unit ?? ''}`);
  const you = c?.own ?? null;
  const tour = c?.tour ?? null;
  const youLoses = you != null && tour != null && (c?.higherBetter ? you < tour : you > tour);
  // The read's own team figure first, so a read shows one Team number here and on the Team board's sheet (which draws only the read's);
  // the standing average stands in only for a read that carries none.
  return { you: c ? fmt(you) : (i.evidence.gauge?.you ?? i.value), team: fmt(c?.team ?? team), tour: fmt(tour), youLoses };
}

/** The one green card: the top read, its comparison, its evidence (none hideable), and what can be done from here. The whole card opens the read. */
export function FeatureCard({
  d,
  lens,
  first,
  name,
  team,
  teamBasis,
  stage,
  coach,
  actions,
  onOpen,
}: {
  d: ChDeepInsight;
  lens: FileLens;
  first: string;
  name: string;
  team: number | null;
  /** The standing rows' window ("all time"), said under the Team cell when the figure is theirs and not the read's own. */
  teamBasis?: string | null;
  stage: ChFileStage;
  coach: string;
  actions: ReactNode;
  onOpen: () => void;
}) {
  const b = d.base;
  const cells = cmpCells(b, team);
  const mine = lens === 'coach';
  const anchor = d.closes?.anchor === 'team' && team != null ? 'the team’s average' : 'the Tour';
  return (
    // A tap anywhere on the card opens the read; the title is the real button, so the actions aren't nested in one.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- the title button is the keyboard path
    <section data-ctl="CTL-P013-158"
      className="feat tap"
      data-ch-pressable
      data-ch-hf-read="top"
      data-ch="file-feature"
      onClick={(e) => {
        if ((e.target as Element).closest?.('button, a')) return;
        onOpen();
      }}
    >
      {mine ? (
        <div className="feat__who">
          <Avatar name={name} size="sm" />
          <span>
            <b>{first}’s top read</b> · {AREA[d.area] ?? 'Course and scoring'}
          </span>
        </div>
      ) : (
        <div className="feat__k">{playerKicker(stage, coach)}</div>
      )}
      <h3 className="feat__t">
        <button data-ctl="CTL-P013-159" type="button" className="feat__open ch-num" aria-label={`Open the read: ${b.title}`} onClick={onOpen}>
          {b.title}
        </button>
      </h3>
      <div className="feat__cmp">
        <div>
          <b className={'ch-num' + (cells.youLoses ? ' loss' : '')}>{cells.you}</b>
          <span>{mine ? first : 'You'}</span>
        </div>
        <div>
          <b className="ch-num">{cells.team}</b>
          {/* A team figure from the standing rows names their window, so it is never read as Team stats' figure for its window. The
              window is its own line by design: "Team, all time" does not fit the phone's cell, and broke after "all". */}
          <span>
            {b.compare?.team == null && team != null && teamBasis ? (
              <>
                Team<span className="ch-sr-only">, </span>
                <small>{teamBasis}</small>
              </>
            ) : (
              'Team'
            )}
          </span>
        </div>
        <div>
          <b className="ch-num">{cells.tour}</b>
          <span>Tour</span>
        </div>
      </div>
      <p className="feat__p ch-num">
        {b.lede}
        {/* L-076: a gap that rounds to nothing is not "worth 0.0 strokes a round"; the sentence is left out. */}
        {d.closes && Number(d.closes.strokes.replace('\u2212', '-')) > 0 && (
          <>
            {' '}
            {mine ? <>Closing it to {anchor}</> : <>Getting to {d.closes?.anchor === 'team' && team != null ? 'the team’s number' : 'the Tour’s number'}</>} is worth <b>{d.closes.strokes} strokes a round</b>.
          </>
        )}
      </p>
      <div className="feat__ev">
        {b.evidence.sample && <span>{b.evidence.sample}</span>}
        {b.evidence.window && <span>{b.evidence.window}</span>}
        {d.firmness && <span>{d.firmness}</span>}
      </div>
      <div className="feat__acts">{actions}</div>
    </section>
  );
}

/**
 * The feature slot with no read to lead it (CH-C34). It says which of these is true: the rounds aren't in yet, they were but too few are
 * recent, everything is read and nothing is open, or what there is isn't firm. The floor and the window are the engine's own.
 */
export function EarlyFeature({ lens, first, rounds, progress, held = false }: { lens: FileLens; first: string; rounds: number | null; progress: ChFileProgress | null; /** There are open reads, and none is firm. */ held?: boolean }) {
  const state = held ? 'held' : noReadsState(progress, rounds);
  const title = {
    held: 'Nothing firm yet',
    clear: 'No open reads',
    resting: 'No new reads right now',
    unknown: 'No open reads',
    new: lens === 'coach' || !progress ? 'No reads yet' : `Your reads start after ${plural(progress.floor, 'full round')}`,
  }[state];
  const counting = progress && (state === 'new' || state === 'resting') ? progress : null;
  const facts = [
    rounds != null ? plural(rounds, 'round') : null,
    !progress ? null : counting ? `Last ${progress.days} days` : `${progress.counted} in the last ${progress.days} days`,
    state !== 'new' && progress?.lastRound ? `Last round ${progress.lastRound}` : null,
  ].filter((f): f is string => !!f);
  return (
    <section className="feat" data-ch="file-feature" data-ch-noreads={state}>
      {lens === 'coach' ? (
        <div className="feat__who">
          <span>
            <b>{first}</b>
          </span>
        </div>
      ) : (
        <div className="feat__k">CoachHelm</div>
      )}
      <h3 className="feat__t">{title}</h3>
      {counting && (
        <div className="prog" role="img" aria-label={`${counting.counted} of ${counting.floor} rounds that count`}>
          {Array.from({ length: counting.floor }, (_, i) => (
            <i key={i} className={i < counting.counted ? 'on' : ''} />
          ))}
          <span>
            {counting.counted} of {counting.floor} rounds that count
          </span>
        </div>
      )}
      {facts.length > 0 && (
        <div className="feat__ev">
          {facts.map((f) => (
            <span key={f}>{f}</span>
          ))}
        </div>
      )}
    </section>
  );
}

/** A coach's feature actions, by stage (06 §6). */
export function CoachActions({ stage, first, assigning, disabled, messageHref, canAssign, onAssign }: { stage: ChFileStage; first: string; assigning: boolean; disabled: boolean; messageHref: string; canAssign: boolean; onAssign: () => void }) {
  const message = (
    <Button data-ctl="CTL-P013-160" variant="ghost" size="lg" className="ch-btn--on-green" href={messageHref} leftIcon={MessageSquare}>
      Message {first}
    </Button>
  );
  if (stage === 'suggested' || stage === 'shown')
    return (
      <>
        <span className="stat-done" role="status">
          <Icon icon={Check} size={18} />
          Sent to {first}
        </span>
        {message}
      </>
    );
  if (stage === 'accepted')
    return (
      <>
        <span className="stat-done" role="status">
          <Icon icon={Check} size={18} />
          {first} accepted it
        </span>
        {message}
      </>
    );
  return (
    <>
      {canAssign && (
        <Button data-ctl="CTL-P013-161" data={{ 'data-ch-hf-assign': '' }} variant="secondary" size="lg" disabled={assigning || disabled} busy={assigning || undefined} onClick={onAssign} leftIcon={Flag}>
          {assigning ? 'Assigning' : 'Assign as focus'}
        </Button>
      )}
      {message}
    </>
  );
}

export function PlanCard({ plan, lens, first, onDrawn }: { plan: ChFilePlan | null; lens: FileLens; first: string; onDrawn?: string }) {
  const mine = lens === 'coach';
  const stage = plan?.stage ?? 'none';
  const meta = stage === 'accepted' ? `Focus since ${plan?.since ?? ''}` : stage === 'declined' ? `Declined ${plan?.handshake.declined ?? ''}` : stage === 'none' ? 'No focus yet' : 'Waiting on an answer';
  const shown = plan?.handshake.shown;
  const shownReached = !!shown && shown !== 'unknown';
  const accepted = !!plan?.handshake.accepted;
  const declined = !!plan?.handshake.declined;
  const line = !plan ? 'No focus yet' : stage === 'accepted' ? `Accepted ${plan.since ?? ''}` : stage === 'declined' ? `You declined this on ${plan.handshake.declined ?? ''}` : stage === 'none' ? 'No focus yet' : 'Waiting for your answer';
  return (
    <section className="card" aria-labelledby="ch-hf-plan" data-ch-anchor="plan">
      <CardHead id="ch-hf-plan" title={mine ? `${first}’s plan` : 'Your plan'} meta={meta} />
      <div className="card__b">
        {mine ? (
          <div className="hs" data-ch-hs={onDrawn}>
            <Step on={stage !== 'none'} label="Suggested" date={plan?.handshake.suggested ?? 'Not yet'} next={shownReached || accepted || declined} />
            <Step on={shownReached || accepted} label={`Shown to ${first}`} date={shown === 'unknown' ? '—' : shownReached ? (shown as string) : accepted ? '—' : 'Not yet'} next={accepted} />
            {declined ? <Step on={false} label="Declined" date={plan?.handshake.declined ?? ''} tone="loss" /> : <Step on={accepted} label="Accepted" date={plan?.handshake.accepted ?? 'Not yet'} />}
          </div>
        ) : (
          <div className="rows ch-hf-coachline">
            <div className="r static">
              <span className="r__ic">
                <Icon icon={Users} size={16} />
              </span>
              <span className="r__t">
                <b>{stage === 'none' ? 'CoachHelm' : plan?.coach ? `From ${plan.coach}` : 'From your coach'}</b>
                <small>{line}</small>
              </span>
            </div>
          </div>
        )}
        {plan?.goal && <GoalBlock goal={plan.goal} />}
        {plan?.practice && (
          <div className="drill">
            <span className="r__ic">
              <Icon icon={Target} size={16} />
            </span>
            <span>
              <b>{plan.practice.drill}</b>
              <small>
                {plan.practice.count} {pluralWord(plan.practice.count, 'session', 'sessions')} logged this week
              </small>
            </span>
          </div>
        )}
      </div>
      {stage === 'none' && mine && <p className="card__n">Assign a focus from any read. {first} sees it as yours, by name.</p>}
    </section>
  );
}

function Step({ on, label, date, next = false, tone }: { on: boolean; label: string; date: string; next?: boolean; tone?: 'loss' }) {
  return (
    <div className={'hs__s' + (on ? ' on' : '') + (next ? ' next' : '') + (tone ? ' is-loss' : '')}>
      <span className="fill" />
      <i>
        {/* Always there, drawn undone: the tick can only draw itself in (M-LNS-16) if it was on the page before the step was reached. */}
        <svg viewBox="0 0 12 12" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M2.5 6.5 5 9l4.5-5.5" />
        </svg>
      </i>
      <b>{label}</b>
      <small>{date}</small>
    </div>
  );
}

/**
 * The goal card: its word, and the check-ins since it started against the goal line, better up (stats and charts audit 2026-11-15,
 * CH-07): a lower-is-better goal (three-putts) draws a falling figure as a rising line, as every other trend in the app does. The
 * word is the check-ins' mean against the baseline past its noise (`goalWord`), never one good round.
 */
const GOAL_W = 320;
const GOAL_H = 112;

function GoalBlock({ goal }: { goal: NonNullable<ChFilePlan['goal']> }) {
  // Drawn at the card's own width in real pixels, with every word outside the drawing (CH-C49): a fixed 320 by 72 stretched its
  // labels and left them on the line.
  const [box, W] = useChartWidth(GOAL_W, { min: 200, max: 720 });
  const H = GOAL_H;
  const vals = [...goal.points.map((p) => p.value), ...(goal.target != null ? [goal.target] : [])];
  const lo = vals.length ? Math.min(...vals) : 0;
  const hi = vals.length ? Math.max(...vals) : 1;
  const pad = (hi - lo || 1) * 0.1;
  const x = (i: number) => (goal.points.length < 2 ? W / 2 : 6 + (i * (W - 12)) / (goal.points.length - 1));
  const y = lineY([lo - pad, hi + pad], 8, H - 8, goal.lowerBetter);
  const chip = goal.word === 'Improved' ? 'gain' : goal.word === 'Worse' ? 'loss' : 'plain';
  const firstPoint = goal.points[0];
  const lastPoint = goal.points[goal.points.length - 1];
  return (
    <div className="goal">
      <div className="goal__t">
        <b>{goal.title}</b>
        <small>{goal.line}</small>
      </div>
      {goal.word && <Badge tone={CHIP_TONE[chip] ?? 'neutral'}>{goal.word}</Badge>}
      {goal.points.length > 0 && (
        <div className="goal__c" ref={box}>
          {goal.target != null && (
            <span className="goal__k ch-num">
              <i aria-hidden="true" />
              Goal {goal.target}
            </span>
          )}
          <svg viewBox={`0 0 ${W} ${H}`} height={H} role="img" aria-label={`${goal.title}: ${goal.points.map((p) => `${p.label} ${p.value}`).join(', ')}`}>
            {goal.target != null && <line x1="0" x2={W} y1={y(goal.target)} y2={y(goal.target)} className="gl" />}
            <polyline points={goal.points.map((p, i) => `${x(i)},${y(p.value)}`).join(' ')} className="pl" />
            {goal.points.map((p, i) => (
              <circle key={i} cx={x(i)} cy={y(p.value)} r={i === goal.points.length - 1 && goal.worse ? 4.5 : 3} className={i === goal.points.length - 1 && goal.worse ? 'pt hi' : 'pt'} />
            ))}
          </svg>
          <div className="goal__d ch-num" aria-hidden="true">
            <span>
              {firstPoint?.label} · {firstPoint?.value}
            </span>
            {goal.points.length > 1 && (
              <span>
                {lastPoint?.label} · {lastPoint?.value}
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function FieldCard({ field }: { field: ChFileField }) {
  const [lo, hi] = field.scale;
  const at = (v: number) => `${((v - lo) / (hi - lo)) * 100}%`;
  return (
    <section className="card" aria-labelledby="ch-hf-field" data-ch-anchor="field">
      <CardHead id="ch-hf-field" title="Last round in context" meta={field.meta} />
      <div className="card__b">
        <div className="field">
          <div className="field__t">
            <b>{field.head}</b>
            <small>{field.sentence}</small>
          </div>
          <div className={'field__fig' + (field.band === 'level' ? ' is-level' : field.band === 'behind' ? ' is-behind' : '')}>
            {field.figure}
            <small>vs the field</small>
          </div>
        </div>
        <div className="dots" role="img" aria-label={`${field.caption}. ${field.label}.`}>
          {field.dots?.map((v, i) => (
            <i key={i} style={{ left: at(v) }} />
          ))}
          <i className="mean" style={{ left: at(field.mean) }} />
          <i className="me" style={{ left: at(field.me) }} />
        </div>
        <div className="dots__lab ch-num">
          <span>{FILE_SIGN(lo)}</span>
          <span>{field.caption}</span>
          <span>{FILE_SIGN(hi)}</span>
        </div>
      </div>
    </section>
  );
}

export function SgCard({ sg, who, standingHref }: { sg: ChFileSg; who: string; standingHref: string | null }) {
  // Where the rounds' strokes gained came from (stats-sg-mix.ts): figures that are all estimate are marked in the head, and the note
  // says how many rounds were shot-tracked. Nothing is added when every round was.
  const mix = sg.needsHoles ? null : sgMixWords(sg.mix);
  const scale = sgScale([...sg.rows.map((r) => r.strokes), ...sg.rows.map((r) => r.team)]);
  const est = !sg.needsHoles && sgIsEstimate(sg.mix);
  return (
    <section className="card" aria-labelledby="ch-hf-sg" data-ch-anchor="sg">
      {/* The mark leads and stands in for the name: added at the end it was the part the phone's head cut off. */}
      <CardHead id="ch-hf-sg" title="Where the strokes go" meta={`${est ? 'Est.' : who} vs Tour${sg.hasTeam ? ' and team' : ''}`} />
      <div className="card__b">
        <div className="sg">
          {sg.rows.map((r) => {
            // A bar's length is its value on the card's own scale (the largest figure, whole strokes, never under 1), so −1.7 and −3.1
            // are not both a full bar; a leg that prints 0.0 draws nothing, not a nub (L-014).
            const shown = r.strokes != null && Number(formatFixed(r.strokes, 1)) !== 0;
            const width = r.strokes == null ? 0 : sgShare(r.strokes, scale) * 50;
            return (
              <div className="sg__row" key={r.id}>
                <span>{r.label}</span>
                <div className="sg__trk">
                  {shown && <i className={`sg__bar ${toneOfStrokes(r.strokes!)}`} style={{ width: `${width}%` }} />}
                  {r.team != null && <i className="sg__team" style={{ left: `${50 + Math.max(-1, Math.min(1, r.team / scale)) * 50}%` }} />}
                </div>
                <b className={r.tone === 'none' ? 'none' : r.tone}>{r.figure}</b>
              </div>
            );
          })}
          <div className="sg__axis">
            <span />
            <div>
              <span>{`${MINUS}${formatFixed(scale, 1)}`}</span>
              <span>Tour</span>
              <span>{`+${formatFixed(scale, 1)}`}</span>
            </div>
            <span />
          </div>
          {sg.hasTeam && (
            <div className="sg__key">
              <i className="sg__team" />
              Team average
            </div>
          )}
        </div>
      </div>
      <p className="card__n ch-num">
        {sg.needsHoles ? (sg.needs === 'rounds' ? `Strokes gained shows from ${FILE_SG_FLOOR} rounds posted hole by hole. ` : 'Strokes gained needs hole-by-hole scores. ') : sg.note ? `${sg.note} ` : ''}
        {/* A separator never starts a line: the space before each "·" does not break. */}
        {sg.source}.{mix && <span data-ch-sg-mix=""> {mix}.</span>}
        {standingHref && (
          <>
            {' '}
            <Link data-ctl="CTL-P013-162" className="lnk" href={standingHref}>
              {sg.standing ? `Full standing, ${sg.standing.toLowerCase()}` : 'Full standing'}
            </Link>
          </>
        )}
      </p>
    </section>
  );
}

function readRow(d: ChDeepInsight, lens: FileLens, assigned: boolean, onOpen: (id: string) => void) {
  const stance = stanceOf(d.base, assigned ? 'proposed' : d.base.assigned);
  const tone = assigned || d.base.assigned ? 'acc' : d.base.strength ? 'gain' : d.base.priority === 'high' ? 'loss' : 'plain';
  const area = AREA[d.area] ?? 'Course and scoring';
  const firm = lens === 'player' ? d.base.evidence.read?.word : d.firmness;
  return (
    <button data-ctl="CTL-P013-163" type="button" className="r r--chip" key={d.base.id} data-ch-hf-read={d.base.id} onClick={() => onOpen(d.base.id)}>
      <Badge tone={CHIP_TONE[tone] ?? 'neutral'}>{stance.word}</Badge>
      <span className="r__t">
        <b className="l2 ch-num">{d.base.title}</b>
        <small className="ch-num">{[area, d.base.value, firm].filter(Boolean).join(' · ')}</small>
      </span>
      <span className="r__e">
        <Icon icon={ChevronRight} size={16} />
      </span>
    </button>
  );
}

/** What is measured, its number and its count, and never the title: a read still learning has nothing to say yet (coachhelm-02). */
function learningText(d: ChDeepInsight) {
  const { evidence, value } = d.base;
  const area = AREA[d.area] ?? 'Course and scoring';
  return (
    <span className="r__t">
      <b className="l2 ch-num">{evidence.label || area}</b>
      <small className="ch-num">{[evidence.label ? area : null, value, evidence.sample].filter(Boolean).join(' · ')}</small>
    </span>
  );
}

/**
 * The reads still learning, closed until asked for. A coach's row opens the read, where its audit and Dismiss are; a player's is
 * the number alone, since the read's page would state what CoachHelm can't stand behind yet.
 */
function LearningReads({ list, onOpen }: { list: readonly ChDeepInsight[]; onOpen: ((id: string) => void) | null }) {
  if (list.length === 0) return null;
  return (
    <details className="ch-hf-learn" data-ch-hf-learning="">
      <summary data-ctl="CTL-P013-350">
        <span className="ch-num">
          {STILL_LEARNING_WORD} ({list.length})
        </span>
        <Icon icon={ChevronDown} size={16} />
      </summary>
      <div className="rows">
        {list.map((d) =>
          onOpen ? (
            <button data-ctl="CTL-P013-351" type="button" className="r r--learn" key={d.base.id} data-ch-hf-read={d.base.id} onClick={() => onOpen(d.base.id)}>
              {learningText(d)}
              <span className="r__e">
                <Icon icon={ChevronRight} size={16} />
              </span>
            </button>
          ) : (
            <div className="r r--learn static" key={d.base.id}>
              {learningText(d)}
            </div>
          ),
        )}
      </div>
      <p className="card__n">These need more shots before they say anything.</p>
    </details>
  );
}

export function ReadsCard({ cards, lens, fa, onOpen, moreLine, dismissedFailed = false }: { cards: ChFileCards; lens: FileLens; fa?: ChFocusActions; onOpen: (id: string) => void; moreLine?: string; /** S8: the dismissed reads did not load, so none are listed because of that, not because there are none. */ dismissedFailed?: boolean }) {
  const mine = lens === 'coach';
  const gone = fa?.dismissed ?? {};
  const open = cards.reads.filter((d) => !gone[d.base.id]);
  const justGone = cards.reads.filter((d) => gone[d.base.id]);
  const dismissed = [...justGone.map((d) => ({ id: d.base.id, title: d.base.title, lifecycle: d.base.lifecycle, ins: d.base, by: null as string | null | undefined })), ...cards.dismissed.filter((x) => !cards.reads.some((d) => d.base.id === x.id)).map((x) => ({ ...x, ins: null as ChInsight | null }))];
  const learning = mine ? open.filter((d) => d.base.learning) : (cards.learning ?? []);
  const firm = open.filter((d) => !d.base.learning);
  if (!mine && firm.length === 0)
    return learning.length === 0 ? null : (
      <section className="card" aria-label={STILL_LEARNING_WORD} data-ch-anchor="reads">
        <LearningReads list={learning} onOpen={null} />
      </section>
    );
  return (
    <section className="card" aria-labelledby="ch-hf-reads" data-ch-anchor="reads">
      <CardHead
        id="ch-hf-reads"
        title={mine ? 'All reads' : 'Also worth knowing'}
        meta={
          mine ? (
            <span className="ch-num">
              {open.length} open{dismissed.length ? ` · ${dismissed.length} dismissed` : ''}
            </span>
          ) : undefined
        }
      />
      {open.length === 0 && dismissed.length === 0 && !(mine && dismissedFailed) ? (
        <p className="card__n ch-hf-none">No open reads</p>
      ) : firm.length === 0 && !(mine && dismissed.length > 0) ? null : (
        <div className="rows">
          {cards.from && firm.length > 0 && <h5 className="ch-hf-from ch-num">{cards.from}</h5>}
          {firm.map((d) => readRow(d, lens, !!fa?.assigned[d.base.id], onOpen))}
          {mine &&
            dismissed.map((x) => (
              <div className="r static undo" key={x.id}>
                <span className="r__ic">
                  <Icon icon={X} size={16} />
                </span>
                <span className="r__t">
                  <b className="ch-num">Dismissed: {x.title}</b>
                  {(x.ins || x.by) && <small className="ch-num">{x.ins ? 'You, just now' : x.by}</small>}
                </span>
                <button data-ctl="CTL-P013-164"
                  type="button"
                  className="lnk"
                  data-ch-hf-undo=""
                  disabled={fa?.busy}
                  onClick={() => {
                    const ins = x.ins ?? ({ id: x.id, lifecycle: x.lifecycle } as unknown as ChInsight);
                    void fa?.undo.run({ playerId: '', first: '', ins });
                  }}
                >
                  {fa?.here('undo', x.id) ? 'Undoing' : 'Undo'}
                </button>
              </div>
            ))}
        </div>
      )}
      <LearningReads list={learning} onOpen={mine ? onOpen : null} />
      {mine && dismissedFailed && (
        <div className="ch-hf-failed">
          <RefreshNotice code="CH-13948" title="Dismissed reads didn’t load" body="None are listed here to undo. Try again." />
        </div>
      )}
      {moreLine && <p className="card__n">{moreLine}</p>}
    </section>
  );
}

export function WorkingCard({ list, onOpen }: { list: ChDeepInsight[]; onOpen: (id: string) => void }) {
  const d = list[0];
  if (!d) return null;
  // The second line as the reads rows say theirs: the area, the figure, and how firm the read is. A title that already states the
  // figure ("Double bogey-or-worse rate: 1.6%") is not followed by it again.
  const meta = [AREA[d.area] ?? 'Course and scoring', d.base.title.includes(d.base.value) ? null : d.base.value, d.base.evidence.read?.word].filter(Boolean).join(' · ');
  return (
    <section className="card" aria-labelledby="ch-hf-working">
      <CardHead id="ch-hf-working" title="What’s working" meta="Top strength" />
      <div className="rows">
        <button data-ctl="CTL-P013-165" type="button" className="r r--chip" data-ch-hf-read={d.base.id} onClick={() => onOpen(d.base.id)}>
          <Badge tone="positive">Working</Badge>
          <span className="r__t">
            <b className="l2 ch-num">{d.base.title}</b>
            <small className="ch-num">{meta}</small>
          </span>
        </button>
      </div>
    </section>
  );
}

export function IntentCard({ intent, first, onEdit }: { intent: ChFileIntent | null; first: string; onEdit: () => void }) {
  const only = (
    <span className="vis">
      <Icon icon={Eye} size={14} />
      Only you
    </span>
  );
  return (
    <section className="card" aria-labelledby="ch-hf-intent" data-ch-anchor="intent">
      <CardHead id="ch-hf-intent" lock title={`Your plan for ${first}`} meta={only} />
      {intent ? (
        <>
          <div className="card__b">
            <dl className="kv">
              <dt>Aim</dt>
              <dd>{fileAimLabel(intent.aim)}</dd>
              <dt>Alerts</dt>
              <dd>{fileAlertLabel(intent.alerts)}</dd>
              <dt>Watching</dt>
              <dd>{intent.watching.length ? intent.watching.map(fileAreaLabel).join(', ') : 'Nothing in particular'}</dd>
              {intent.note && (
                <>
                  <dt>Note</dt>
                  <dd className="is-note">{intent.note}</dd>
                </>
              )}
            </dl>
          </div>
          <p className="card__n ch-num">
            <button data-ctl="CTL-P013-166" type="button" className="lnk ch-hf-44" data-ch-hf-intent-edit="" onClick={onEdit}>
              Edit plan
            </button>
          </p>
        </>
      ) : (
        <div className="card__b">
          <p className="cb-p">
            Not set yet. Until you set one, CoachHelm treats {first} as <b>Develop</b> with <b>Balanced</b> alerts.
          </p>
          <Button data-ctl="CTL-P013-167" data={{ 'data-ch-hf-intent-edit': '' }} variant="secondary" size="lg" onClick={onEdit}>
            Set a plan
          </Button>
        </div>
      )}
    </section>
  );
}

export function TrackCard({ track, first }: { track: ChFileTrack; first: string }) {
  const measured = track.rows.length > 0;
  return (
    <section className="card" aria-labelledby="ch-hf-track" data-ch-anchor="track">
      <CardHead id="ch-hf-track" title={`${first}’s track record`} meta="This season" />
      {track.assigned === 0 ? (
        <div className="card__b">
          <p className="cb-p">No focus assigned to {first} yet this season. Each one a coach assigns lands here with how it went.</p>
        </div>
      ) : (
        <div className="card__b">
          <div className="tr3">
            <div>
              <b>{track.assigned}</b>
              <span>Focuses assigned</span>
            </div>
            <div>
              <b className={measured ? 'gain' : ''}>{measured ? track.improved : '—'}</b>
              <span>Improved</span>
            </div>
            <div>
              <b>{measured ? track.noChange : '—'}</b>
              <span>No change</span>
            </div>
            <div>
              <b>{measured ? track.worse : '—'}</b>
              <span>Got worse</span>
            </div>
          </div>
          {!measured && <p className="cb-p">Not measured yet. {track.open} open.</p>}
          {measured && (
            <div className="rows ch-hf-trackrows">
              {track.rows.map((r) => (
                <div className="r r--chip static" key={r.id}>
                  <Badge tone={r.word === 'Improved' ? 'positive' : 'neutral'}>{r.word}</Badge>
                  <span className="r__t">
                    <b className="ch-num">{r.title}</b>
                    {r.meta && <small className="ch-num">{r.meta}</small>}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

/** A bar's side on the strokes rail: which way it's drawn. */
function toneOfStrokes(v: number): 'loss' | 'gain' {
  return v >= 0 ? ('gain' as const) : ('loss' as const);
}
