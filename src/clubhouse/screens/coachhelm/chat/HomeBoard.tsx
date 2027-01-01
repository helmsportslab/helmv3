'use client';

import { ArrowUpRight, CalendarDays, ChartNoAxesColumn, Check, ChevronRight, Flag, ListChecks, MessageCircleQuestion, TrendingDown, TrendingUp, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { Suspense, use, useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import type { AskAllowanceBucket, ChAskBoard, ChAskData, ChAskFinding, ChAskLastRound, ChAskLegKey, ChAskMover, ChAskNextEvent, ChAskScoring, ChAskStrokes } from '../../../data/coachhelm-chat-shape';
import { pulseGapsLabel } from '../../../data/coachhelm-shape';
import { formatAvg, formatSG, formatToPar, toParWords } from '../../../lib/format';
import { plural } from '../../../lib/plural';
import { useChClockText } from '../../../lib/use-clock';
import { Line } from '../../../ui/charts/Line';
import { useChartWidth } from '../../../ui/charts/use-chart-width';
import type { GolfGlyphName } from '../../../ui/golf-glyphs';
import { EMPTY_COPY } from '../../../ui/empty-copy';
import { BrassSeat, DateSeat, Spark, StatFigure } from '../../../ui/Brass';
import { Icon } from '../../../ui/Icon';
import { Tile } from '../../../ui/Tile';
import { AskCardsLoading } from './AskSkeleton';
import { AskDigestCard } from './DigestCard';
import { biggestLoss, homeFindings, homeStarters, legQuestion, moverQuestion, nextSteps, setupRows, stepsLeft } from './home-a';
import { PulseRetry } from './PulseRetry';

/**
 * What CoachHelm already knows, under the box (Nick, 1 Jan 2027: "more widgets and detail", "more detail and intentionality"). Every figure
 * is a question: pressing one asks about it. The strokes panel leads because it answers what the page is for, what is costing shots.
 *
 * Brass points: at what a finding is about, the biggest loss, the newest round, the next date. The arrows are quiet, and green and amber say
 * better and worse, so brass never has to.
 *
 * A player's board draws their own rounds, focus and week only. Findings, movers, the next event and the digest are never read for them.
 */
export function AskHomeBoard(props: HomeBoardProps) {
  const { data, desk } = props;
  // A team's rounds come after the page does. The cards come in together, because what one draws decides what another leaves out.
  if (!data.boardSoon || data.noRounds) return <HomeCards {...props} />;
  return (
    <Suspense
      fallback={<AskCardsLoading desk={desk} inPage between={data.digest && <AskDigestCard digest={data.digest} show={desk ? undefined : 3} />} />}
    >
      <ArrivingCards {...props} board={data.boardSoon} />
    </Suspense>
  );
}

function ArrivingCards({ board, ...props }: HomeBoardProps & { board: Promise<ChAskBoard> }) {
  return <HomeCards {...props} data={{ ...props.data, board: use(board) }} />;
}

interface HomeBoardProps {
  data: ChAskData;
  desk: boolean;
  /** Nothing that reads again is offered while it could not. */
  offline: boolean;
  onAsk: (text: string) => void;
  /** A player out of this week's Ask: the card that says so. Every question on the page then rests. */
  outCard?: ReactNode;
}

function HomeCards({ data, onAsk, desk, offline, outCard }: HomeBoardProps) {
  const { board } = data;
  const player = data.role === 'player';
  const ask = outCard ? null : onAsk;
  if (data.noRounds && !player) {
    return (
      <Board>
        <div className="ch-akb__row">
          <Setup data={data} />
          <Starters data={data} onAsk={ask} />
        </div>
      </Board>
    );
  }
  const lead = board && <Strokes board={board} player={player} offline={offline} onAsk={ask} />;
  const side = player ? (
    <>
      {board?.last && <LastRound round={board.last} onAsk={ask} />}
      <Focus data={data} onAsk={ask} />
    </>
  ) : (
    <WorthALook data={data} desk={desk} offline={offline} onAsk={ask} />
  );
  return (
    <Board>
      {outCard}
      <div className="ch-akb__row is-lead">
        {lead}
        <div className="ch-akb__side">{side}</div>
      </div>
      {/* A desk has the width for every line; a phone keeps the first three and the rest one press away. */}
      {!player && data.digest && <AskDigestCard digest={data.digest} show={desk ? undefined : 3} />}
      <div className="ch-akb__row">
        {!player && board?.next !== undefined && <NextUp event={board.next} onAsk={ask} />}
        {!player && board?.movers && <Movers movers={board.movers} onAsk={ask} />}
        {board?.scoring && <Scoring scoring={board.scoring} player={player} onAsk={ask} />}
        {player && !outCard && <Starters data={data} onAsk={ask} />}
      </div>
    </Board>
  );
}

function Board({ children }: { children: ReactNode }) {
  return (
    <div className="ch-akb" data-ch="ask-board">
      {children}
    </div>
  );
}

type Ask = ((text: string) => void) | null;

/** The foot of a card: what its press asks, in the words that are sent. */
function AskFoot({ text, label, onAsk }: { text: string; label: string; onAsk: Ask }) {
  if (!onAsk) return null;
  return (
    <div className="ch-akb__foot">
      <button data-ctl="CTL-P013-401" type="button" className="ch-akb__ask" data-ch-ask-source="" data-ch-press="" onClick={() => onAsk(text)}>
        <span>{label}</span>
        <Icon icon={ArrowUpRight} size={16} />
      </button>
    </div>
  );
}

const GLYPH: Record<ChAskLegKey, GolfGlyphName> = { tee: 'tee', approach: 'target', around: 'chip', putting: 'putt' };

/** Where the strokes go: the total against Tour, then each part on one zero line, the biggest loss in brass. */
/** The bars have grown out once since the app opened: coming back to the board shows them drawn. */
let barsGrown = false;

function Strokes({ board, player, offline, onAsk }: { board: ChAskBoard; player: boolean; offline: boolean; onAsk: Ask }) {
  const s = board.strokes;
  const [still] = useState(() => barsGrown);
  useEffect(() => {
    barsGrown = true;
  }, []);
  const window = player ? 'Your last 10 rounds' : 'Each player’s last 10 rounds';
  return (
    <section className="ch-akb-sg ch-br-green ch-br-frame" data-on-green="" aria-labelledby="ch-akb-sg" data-empty={s ? undefined : ''} data-still={still ? '' : undefined}>
      <header>
        <h3 id="ch-akb-sg">Where the strokes go</h3>
        <small>{s && board.sgBasisUnknown ? `${window}. SG basis unknown` : window}</small>
      </header>
      {s ? <StrokesFigures s={s} player={player} onAsk={onAsk} /> : <StrokesEmpty failed={board.failed} player={player} offline={offline} />}
    </section>
  );
}

function StrokesFigures({ s, player, onAsk }: { s: ChAskStrokes; player: boolean; onAsk: Ask }) {
  const values = s.legs.map((l) => l.value ?? 0);
  // One scale for the four, with room on the side that has the longer bar: a team losing everywhere doesn't get half a panel of nothing.
  const low = Math.min(0, ...values);
  const high = Math.max(0, ...values);
  const span = Math.max(high - low, 1);
  const zero = (-low / span) * 100;
  const worst = biggestLoss(s);
  return (
    <>
      <StatFigure size="lg" label="Against Tour" value={formatSG(s.total)} unit="strokes a round" />
      <ul style={{ ['--ch-akb-zero' as string]: `${zero}%` }}>
        {s.legs.map((l) => {
          const look = l.key === worst;
          const size = (Math.abs(l.value ?? 0) / span) * 100;
          const from = (l.value ?? 0) < 0 ? zero - size : zero;
          return (
            <li key={l.key} data-look={look || undefined}>
              <button data-ctl="CTL-P013-402" type="button" data-ch-ask-source="" disabled={!onAsk || l.value == null} onClick={() => onAsk?.(legQuestion(l, player))}>
                <span className="ch-akb-sg__what">
                <BrassSeat icon={GLYPH[l.key]} size={36} tone={look ? 'foil' : 'quiet'} />
                <span className="ch-akb-sg__name">
                  <b>{l.label}</b>
                  {!player && l.worst && (
                    <small>
                      {l.worst.name} {formatSG(l.worst.value)}
                    </small>
                  )}
                  {player && look && <small>Costing you the most</small>}
                </span>
                </span>
                <span className="ch-akb-sg__bar">
                <span className="ch-akb-sg__track" aria-hidden="true">
                  <i style={{ insetInlineStart: `${from}%`, inlineSize: `${size}%`, transformOrigin: (l.value ?? 0) < 0 ? '100% 50%' : '0 50%' } as CSSProperties} />
                </span>
                <span className="ch-akb-sg__v ch-num">{formatSG(l.value)}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <footer>
        <span>{s.players == null ? plural(s.rounds, 'round') : `${plural(s.rounds, 'round')} by ${plural(s.players, 'player')}`}</span>
        {onAsk && <span>Press a part to ask about it</span>}
      </footer>
    </>
  );
}

/** No total yet, or the rounds did not read: the same four parts, drawn with nothing in them, and the reason. */
function StrokesEmpty({ failed, player, offline }: { failed: boolean; player: boolean; offline: boolean }) {
  return (
    <>
      <div className="ch-akb-sg__none" aria-hidden="true">
        {(Object.keys(GLYPH) as ChAskLegKey[]).map((k) => (
          <BrassSeat key={k} icon={GLYPH[k]} size={36} tone="quiet" />
        ))}
      </div>
      {failed ? (
        <div className="ch-akb-sg__why" role="status">
          <p>The rounds didn’t load, so these figures are missing. You can still ask.</p>
          {!offline && <PulseRetry />}
        </div>
      ) : (
        <p className="ch-akb-sg__why">{player ? 'Your strokes gained shows here after three full rounds with hole scores.' : 'Strokes gained shows here once a player has three full rounds with hole scores.'}</p>
      )}
    </>
  );
}

const LOOK_ROWS = 4;

/** What the summary found. With nothing found it says so, and offers what is still worth asking. */
function WorthALook({ data, desk, offline, onAsk }: { data: ChAskData; desk: boolean; offline: boolean; onAsk: Ask }) {
  const clockText = useChClockText();
  const findings = homeFindings(data).slice(0, LOOK_ROWS);
  const brief = data.suggestions.find((s) => s.id === 'brief');
  const elsewhere = (data.pulse?.findings.length ?? 0) > 0;
  const missing = data.pulse?.missing;
  const gap = !data.pulse ? 'I couldn’t check what’s new just now.' : missing?.length ? `${pulseGapsLabel(missing)} didn’t load, so ${findings.length || elsewhere ? 'there may be more' : 'I can’t say what stands out'}.` : null;
  // Beside the strokes on a desktop, one or two findings leave room for what to do about the figures. A phone has no room to fill.
  const steps = desk && findings.length > 0 && findings.length < 3 ? nextSteps(data) : [];
  const asOf = data.pulse?.asOfLabel;
  return (
    <Tile title="Worth a look" level={3} list rank="rim" meta={asOf ? <small>as of {clockText(asOf)}</small> : undefined} className="ch-akb-look">
      {findings.length > 0 && (
        <ul className="ch-akb__rows" aria-label="Worth a look">
          {findings.map((f) => (
            <Finding key={f.id} finding={f} onAsk={onAsk} />
          ))}
        </ul>
      )}
      {steps.length > 0 && (
        <div className="ch-akb-look__next">
          <h4>What to do about it</h4>
          <QuestionRows rows={steps} onAsk={onAsk} />
        </div>
      )}
      {gap && (
        <div className="ch-aka-gap">
          <p className="ch-aka-cards__gap">{gap}</p>
          {!offline && <PulseRetry />}
        </div>
      )}
      {findings.length === 0 && (
        <>
          {!gap && (
            <p className="ch-akb-look__quiet">
              <span aria-hidden="true">
                <Icon icon={Check} size={16} />
              </span>
              {elsewhere ? 'Nothing else stands out. Good questions to ask next:' : 'Nothing stands out. Good questions while it’s quiet:'}
            </p>
          )}
          <StarterRows data={data} onAsk={onAsk} />
        </>
      )}
      {findings.length > 0 && brief && <AskFoot label="Ask for the full brief" text={brief.text} onAsk={onAsk} />}
    </Tile>
  );
}

/** What a finding is about, as the icon in its seat. Scoring shows which way it went. */
function findingIcon(f: ChAskFinding): LucideIcon {
  if (f.category === 'Schedule') return CalendarDays;
  if (f.category === 'Tasks') return ListChecks;
  if (f.category === 'Focus areas') return Flag;
  if (f.category === 'Scoring') return f.tone === 'positive' ? TrendingUp : TrendingDown;
  return ChartNoAxesColumn;
}

function Finding({ finding: f, onAsk }: { finding: ChAskFinding; onAsk: Ask }) {
  return (
    <li>
      <button data-ctl="CTL-P013-326" type="button" data-ch-ask-source="" data-ch-code="CH-13721" disabled={!onAsk} onClick={() => onAsk?.(f.ask ?? `${f.headline}. What’s behind it, and what should I do?`)}>
        <BrassSeat icon={findingIcon(f)} />
        <span className="ch-akb__two">
          <b>{f.headline}</b>
          {/* The dot between two players stays with the one before it, so no line starts with a dot. */}
          {f.evidence && <small>{f.evidence.replaceAll(' · ', '\u00a0· ')}</small>}
        </span>
        <Icon icon={ArrowUpRight} size={16} />
      </button>
    </li>
  );
}

function StarterRows({ data, onAsk, limit }: { data: ChAskData; onAsk: Ask; limit?: number }) {
  return <QuestionRows rows={homeStarters(data, limit)} onAsk={onAsk} />;
}

function QuestionRows({ rows, onAsk }: { rows: ReadonlyArray<{ id: string; text: string }>; onAsk: Ask }) {
  return (
    <ul className="ch-akb__rows">
      {rows.map((s) => (
        <li key={s.id}>
          <button data-ctl="CTL-P013-403" type="button" data-ch-ask-source="" disabled={!onAsk} onClick={() => onAsk?.(s.text)}>
            <b>{s.text}</b>
            <Icon icon={ArrowUpRight} size={16} />
          </button>
        </li>
      ))}
    </ul>
  );
}

/** The questions no card answers. A player's card also says how much Ask the week has left: it is what they would spend here. */
function Starters({ data, onAsk }: { data: ChAskData; onAsk: Ask }) {
  return (
    <Tile title="Good questions" level={3} icon={MessageCircleQuestion} list>
      <StarterRows data={data} onAsk={onAsk} />
      {data.role === 'player' && data.allowance && <ThisWeek bucket={data.allowance} />}
    </Tile>
  );
}

/** The team's next event: the date on a brass-rimmed leaf, who has answered, and the calendar one press away. */
function NextUp({ event: e, onAsk }: { event: ChAskNextEvent | null; onAsk: Ask }) {
  if (!e) {
    return (
      <Tile title="Next up" level={3} icon={CalendarDays} className="ch-akb-next">
        <p className="ch-akb__none">{EMPTY_COPY.noEvents('coming up')} in the next two weeks.</p>
        <div className="ch-akb__foot">
          <Link data-ctl="CTL-P013-404" className="ch-akb__ask" href="/golf/dashboard/calendar?new=1">
            <span>Add an event</span>
            <Icon icon={ChevronRight} size={16} />
          </Link>
        </div>
      </Tile>
    );
  }
  const r = e.replies;
  const left = r ? r.asked - r.going - r.maybe - r.out : 0;
  const marks = r ? (['going', 'maybe', 'out'] as const).flatMap((k) => Array<string>(r[k]).fill(k)) : [];
  return (
    <Tile title="Next up" level={3} icon={CalendarDays} meta={e.away} className="ch-akb-next">
      <Link data-ctl="CTL-P013-405" className="ch-akb-next__ev" href={e.href} aria-label={`${e.title}, ${e.month} ${e.day}, ${e.when}. Open in the calendar`}>
        <DateSeat value={e.day} word={e.month} wordFirst size="lg" />
        <span className="ch-akb__two">
          <b>{e.title}</b>
          <small>{[e.when, e.place].filter(Boolean).join(', ')}</small>
        </span>
        <Icon icon={ChevronRight} size={18} />
      </Link>
      {r && (
        <div className="ch-akb-next__rsvp">
          <span className="ch-akb-next__pips" aria-hidden="true" style={{ ['--ch-akb-pips' as string]: r.asked }}>
            {Array.from({ length: r.asked }, (_, i) => (
              <i key={i} data-in={marks[i]} />
            ))}
          </span>
          <p>
            <b className="ch-num">{r.going}</b> going{r.maybe > 0 && <>, <b className="ch-num">{r.maybe}</b> maybe</>}{r.out > 0 && <>, <b className="ch-num">{r.out}</b> can’t</>}, <b className="ch-num">{left}</b> to answer
          </p>
        </div>
      )}
      {/* Under way, there is nothing left to prepare and nobody left to remind. */}
      {e.away === 'Under way' ? null : left > 0 ? (
        <AskFoot label={`Remind the ${left === 1 ? 'one' : left} still to answer`} text={`Send an RSVP reminder for ${e.title}`} onAsk={onAsk} />
      ) : (
        <AskFoot label="Ask what to work on first" text={`What should we work on before ${e.title}?`} onAsk={onAsk} />
      )}
    </Tile>
  );
}

const tenth = (v: number) => Math.round(v * 10) / 10;
const MOVERS_SHOWN = 4;

/** Players whose last three rounds moved, with the six compared: up is better. */
function Movers({ movers, onAsk }: { movers: ChAskMover[]; onAsk: Ask }) {
  const shown = movers.slice(0, MOVERS_SHOWN);
  return (
    <Tile title="On the move" level={3} list icon={TrendingUp} meta={shown.length > 0 ? 'Last 6 rounds' : undefined} className="ch-akb-move">
      {shown.length === 0 ? (
        <p className="ch-akb__none">Nobody has moved by a stroke or more. It takes six recent rounds to tell.</p>
      ) : (
        <ul className="ch-akb__rows">
          {shown.map((m) => {
            const better = m.delta < 0;
            return (
              <li key={m.id}>
                <button data-ctl="CTL-P013-406" type="button" data-ch-ask-source="" disabled={!onAsk} onClick={() => onAsk?.(moverQuestion(m))}>
                  <span className="ch-akb__two">
                    <b>{m.name}</b>
                    <small>
                      <b className="ch-num" data-tone={better ? 'gain' : 'loss'}>
                        {formatAvg(Math.abs(m.delta))} {better ? 'better' : 'worse'}
                      </b>{' '}
                      since {m.since}
                    </small>
                  </span>
                  <span className="ch-akb-move__s">
                    <Spark values={m.rounds} lowerIsUp label={`Six rounds to par, ${formatToPar(m.rounds[0]!)} to ${formatToPar(m.rounds[m.rounds.length - 1]!)}`} />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Tile>
  );
}

/** The scoring average, and each playing day (a team) or round (a player) against par, better up. */
function Scoring({ scoring: s, player, onAsk }: { scoring: ChAskScoring; player: boolean; onAsk: Ask }) {
  const [ref, width] = useChartWidth(300);
  const points = s.points.map((p) => ({ x: p.label, y: p.toPar }));
  const first = s.points[0];
  const last = s.points[s.points.length - 1];
  const fmt = (v: number) => formatToPar(tenth(v));
  return (
    <Tile title="Scoring" level={3} icon={ChartNoAxesColumn} className="ch-akb-score">
      <StatFigure label="Average score" value={formatAvg(s.avg)} context={player ? `Your last ${plural(s.rounds, 'round')}` : `${plural(s.rounds, 'round')}, all players`} />
      {points.length > 1 && first && last && (
        <div ref={ref} className="ch-akb-score__chart">
        <Line
          width={width}
          points={points}
          lowerIsBetter
          marks="last"
          ends="spread"
          size="phone"
          height={132}
          format={fmt}
          readAt="tip"
          baseline={{ value: 0, label: 'Par' }}
          label={`${player ? 'Your rounds' : 'The team’s average each day'} against par, ${first.label} to ${last.label}: from ${fmt(first.toPar)} to ${fmt(last.toPar)}.`}
        />
        </div>
      )}
      <AskFoot label="Ask what has changed" text={player ? 'How has my scoring moved over my last 10 rounds, and why?' : 'How has our scoring moved lately, and what is behind it?'} onAsk={onAsk} />
    </Tile>
  );
}

/** A player's week of Ask: a word and a level, never an amount (AK10b). */
function ThisWeek({ bucket }: { bucket: AskAllowanceBucket }) {
  const low = bucket !== 'plenty';
  return (
    <div className="ch-akb-week">
      <p>
        Ask this week: <b>{low ? 'running low' : 'plenty left'}</b>. Resets Monday.
      </p>
      <i className="ch-akb-week__bar" aria-hidden="true" data-low={low || undefined} />
    </div>
  );
}

/** A player's last round: the score, what helped, what hurt, and the round one press away. */
function LastRound({ round: r, onAsk }: { round: ChAskLastRound; onAsk: Ask }) {
  const parts = [r.best && { ...r.best, word: 'Best part', tone: 'gain' }, r.worst && { ...r.worst, word: 'Cost the most', tone: 'loss' }].filter((p) => p != null);
  return (
    <Tile title="Last round" level={3} icon={Flag} rank="rim" meta={r.date} className="ch-akb-last">
      <Link data-ctl="CTL-P013-407" className="ch-akb-last__r" href={`/golf/dashboard/rounds/${r.id}`} aria-label={`${r.course}, ${r.score}, ${toParWords(r.toPar)}. Open the round`}>
        <span className="ch-akb-last__s" aria-hidden="true">
          <b className="ch-num">{r.score}</b>
          {r.toPar != null && <small className="ch-num" data-under={r.toPar < 0 || undefined}>{formatToPar(r.toPar)}</small>}
        </span>
        <span className="ch-akb__two">
          <b>{r.course}</b>
          <small>{r.kind ?? 'Open the round'}</small>
        </span>
        <Icon icon={ChevronRight} size={18} />
      </Link>
      {parts.length > 0 && (
        <dl className="ch-akb-last__p">
          {parts.map((p) => (
            <div key={p.word}>
              <dt>{p.word}</dt>
              <dd>
                {p.label} <b className="ch-num" data-tone={p.tone}>{formatSG(p.value)}</b>
              </dd>
            </div>
          ))}
        </dl>
      )}
      <AskFoot label="Ask how it went" text={`What went well and what cost me shots in my ${r.date} round at ${r.course}?`} onAsk={onAsk} />
    </Tile>
  );
}

/** A player's focus. A read that failed leaves the card out: "no focus" would be a claim. */
function Focus({ data, onAsk }: { data: ChAskData; onAsk: Ask }) {
  const focus = data.focus;
  if (!focus) return null;
  return (
    <Tile title="Your focus" level={3} list className="ch-akb-focus">
      {focus.length === 0 ? (
        <>
          <p className="ch-akb__none">No focus area set yet. Ask where to put your practice time.</p>
          <AskFoot label="Ask what to focus on" text="What should I focus on in practice right now?" onAsk={onAsk} />
        </>
      ) : (
        <ul className="ch-akb__rows">
          {focus.map((l) => (
            <li key={l.text}>
              <button data-ctl="CTL-P013-346" type="button" data-ch-ask-source="" data-ch-code="CH-13721" disabled={!l.ask || !onAsk} onClick={() => l.ask && onAsk?.(l.ask)}>
                <BrassSeat icon={l.trend === 'up' ? TrendingUp : l.trend === 'warn' ? TrendingDown : Flag} />
                <span className="ch-akb__two">
                  <b>{l.text}</b>
                  {/* One with no outcome yet says nothing, so nothing claims a direction. */}
                  {l.trend && <small>{l.trend === 'up' ? 'Getting better' : 'Slipping'}</small>}
                </span>
                {onAsk && l.ask && <Icon icon={ArrowUpRight} size={16} />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </Tile>
  );
}

/** A team with players and no rounds: the steps, how many are done, and the next one filled. */
function Setup({ data }: { data: ChAskData }) {
  const rows = setupRows(data.setup);
  const done = rows.filter((r) => r.done).length;
  return (
    <Tile title={stepsLeft(rows).replace(/\.$/, '')} level={3} meta={`${done} of ${rows.length} done`} className="ch-akb-setup" code="CH-13322">
      <div className="ch-aka-setup">
        <div className="ch-aka-setup__meter" role="progressbar" aria-label="Setup" aria-valuemin={0} aria-valuemax={rows.length} aria-valuenow={done} aria-valuetext={`${done} of ${rows.length} done`}>
          <i style={{ inlineSize: `${(done / rows.length) * 100}%` }} />
        </div>
        <ul>
          {rows.map((r) => (
            <li key={r.id} data-done={r.done || undefined}>
              <span className="ch-aka-setup__tick" aria-hidden="true">
                {r.done ? <Icon icon={Check} size={14} /> : r.id === 'round' ? <Icon icon={Flag} size={14} /> : <Icon icon={CalendarDays} size={14} />}
              </span>
              <span className="ch-aka-setup__t">
                <b>
                  {r.title}
                  {r.done && <span className="ch-sr-only"> (done)</span>}
                </b>
                <small>{r.sub}</small>
              </span>
              {r.href && r.action && (
                <Link data-ctl="CTL-P013-316" className={'ch-aka-setup__go' + (r.id === 'round' ? ' is-primary' : '')} href={r.href} aria-label={`${r.action}: ${r.title}`}>
                  {r.action}
                </Link>
              )}
            </li>
          ))}
        </ul>
      </div>
    </Tile>
  );
}
