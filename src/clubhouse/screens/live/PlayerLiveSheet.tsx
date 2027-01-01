'use client';

import { ChevronDown, Flag, MessageSquare } from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';
import { LIVE_COPY, MOMENTS_TITLE } from '../../live/copy';
import { beadOrder, laneFreshness, laneSubline, nextHole, orderedHoles, thruText, toParText, toParWords, type LiveHole, type LiveLane, type LiveMoment } from '../../live/model';
import { formatClock } from '../../lib/dates';
import { firstName } from '../../lib/names';
import { plural } from '../../lib/plural';
import { NoData } from '../../ui/NoData';
import { rebuiltHref } from '../../shell/nav';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { Modal } from '../../ui/Modal';
import { ScrollRegion } from '../../ui/ScrollRegion';
import { ScoreMark } from '../../ui/ScoreMark';
import { useChClockText } from '../../lib/use-clock';
import { messagesPrefillHref } from '../messages/prefill';
import { PaceLine, RoundLine } from './RoundLine';
import '../../styles/live.css';
import '../../styles/live-board.css';

/**
 * One player's round, in a sheet on the phone and a panel on a wide screen (4.3). Where they are is a hole, never a
 * map position: nothing here reads location. The coach gets Message (prefilled, never sent) and, for a qualifier, Open
 * qualifier; a teammate's read-only sheet gets neither (4.5).
 */

const sum = (xs: Array<number | null>) => (xs.some((x) => x == null) ? null : xs.reduce<number>((a, b) => a + (b ?? 0), 0));

const FRONT = [1, 2, 3, 4, 5, 6, 7, 8, 9];
const BACK = [10, 11, 12, 13, 14, 15, 16, 17, 18];

/** The nines these players play, front first: one row for a nine-hole round, both for eighteen (or with nobody to place). */
function ninesOf(lanes: readonly LiveLane[]): number[][] {
  const played = new Set(lanes.flatMap((l) => beadOrder(l)));
  const nines = [FRONT, BACK].filter((nine) => nine.some((n) => played.has(n)));
  return nines.length ? nines : [FRONT, BACK];
}

/**
 * The scorecard as real tables (7): hole, par and score by row header, a nine each, one 11-column grid of cells. While a nine
 * is being played its par total covers the holes with a score, as its score does, so the two compare; the line under
 * the card says so. A nine not started keeps its own par.
 */
export function LiveScorecard({ lane }: { lane: LiveLane }) {
  const byNumber = new Map(orderedHoles(lane).map((h) => [h.n, h]));
  const nines = ninesOf([lane]).map((holes) => {
    const cells = holes.map((n): LiveHole => byNumber.get(n) ?? { n, par: null, yds: null, score: null, at: null });
    const scored = cells.filter((c) => c.score != null);
    return {
      ...(holes === FRONT ? { label: 'Front nine', cap: 'Out' } : { label: 'Back nine', cap: 'In' }),
      cells,
      par: sum((scored.length ? scored : cells).map((c) => c.par)),
      score: scored.length ? sum(scored.map((c) => c.score)) : null,
      partial: scored.length > 0 && scored.length < cells.length ? scored.length : 0,
    };
  });
  const partial = nines.filter((n) => n.partial > 0);
  return (
    <>
    <ScrollRegion label="Scorecard" className="ch-lv-scgrid">
      {nines.map((nine) => (
        <table key={nine.label} className="ch-lv-sc">
          <caption className="ch-sr-only">{nine.label}</caption>
          <thead>
            <tr>
              <th scope="row">Hole</th>
              {nine.cells.map((c) => (
                <th key={c.n} scope="col" className="ch-num">
                  {c.n}
                </th>
              ))}
              <th scope="col">{nine.cap}</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">Par</th>
              {nine.cells.map((c) => (
                <td key={c.n} className="ch-num">
                  {c.par ?? <NoData />}
                </td>
              ))}
              <td className="ch-num">{nine.par ?? <NoData />}</td>
            </tr>
            <tr>
              <th scope="row">Score</th>
              {nine.cells.map((c) => (
                <td key={c.n}>
                  <ScoreMark score={c.score} par={c.par} size="sm" />
                </td>
              ))}
              <td className="ch-num">{nine.score ?? <NoData />}</td>
            </tr>
          </tbody>
        </table>
      ))}
    </ScrollRegion>
    {partial.length > 0 && <p className="ch-lv-note">{partial.map((n) => `${n.cap} adds up the ${plural(n.partial, 'hole')} played so far.`).join(' ')}</p>}
    </>
  );
}

/** A hole's tokens: a whole foursome is drawn; a fuller hole draws three and counts the rest. */
const TOKENS = 4;

/**
 * Where they are (4.3 item 3): the holes of the course in rows of nine, and a token on the hole each player plays
 * next. In a player's sheet it holds one token; in the desktop panel with nothing selected, everyone's (CH-16618). The
 * strip is a picture: VoiceOver reads one line per hole someone is on, with every name.
 */
export function CourseRibbon({ lanes, label }: { lanes: readonly LiveLane[]; label: string }) {
  const rows = ninesOf(lanes);
  const at = useMemo(() => {
    const m = new Map<number, LiveLane[]>();
    for (const l of lanes) {
      const n = nextHole(l)?.hole;
      if (n != null) m.set(n, [...(m.get(n) ?? []), l]);
    }
    return m;
  }, [lanes]);
  const places = [...at].sort(([a], [b]) => a - b);
  return (
    <div className="ch-lv-ribbon" role="group" aria-label={label}>
      {places.map(([n, here]) => (
        <span key={n} className="ch-sr-only">{`Hole ${n}: ${here.map((l) => l.name || 'Player').join(', ')}`}</span>
      ))}
      {rows.map((row) => (
        <div key={row[0]} className="ch-lv-ribbon__row" aria-hidden="true">
          {row.map((n) => {
            const here = at.get(n) ?? [];
            const drawn = here.length > TOKENS ? here.slice(0, TOKENS - 1) : here;
            const rest = here.slice(drawn.length);
            return (
              <span key={n} className="ch-lv-ribbon__hole ch-num" data-here={here.length ? '' : undefined}>
                <span>{n}</span>
                {drawn.map((l) => (
                  <span key={l.roundId} className="ch-lv-ribbon__token" title={l.name}>
                    {l.initials.slice(0, 2)}
                  </span>
                ))}
                {rest.length > 0 && (
                  <span className="ch-lv-ribbon__token" data-more="" title={rest.map((l) => l.name).join(', ')}>
                    +{rest.length}
                  </span>
                )}
              </span>
            );
          })}
        </div>
      ))}
      {places.length === 0 && <p className="ch-lv-note">No one is playing a hole right now.</p>}
    </div>
  );
}

export function PlayerLiveBody({
  lane,
  moments,
  now,
  coach,
  hours,
}: {
  lane: LiveLane;
  moments: readonly LiveMoment[];
  now: number | null;
  coach: boolean;
  hours: '12' | '24';
}) {
  const clock = useChClockText();
  const next = nextHole(lane);
  const f = now == null ? { kind: 'fresh' as const } : laneFreshness(lane, now);
  const msgRaw = coach ? messagesPrefillHref({ players: [lane.playerId], draft: '', title: lane.name }) : null;
  const msg = msgRaw ? rebuiltHref(msgRaw, 'coach') : null;
  const qualifierHref = coach && lane.roundType === 'qualifier' && lane.qualifierId ? rebuiltHref(`/golf/dashboard/qualifiers/${lane.qualifierId}`, 'coach') : null;
  const list = moments.filter((m) => m.roundId === lane.roundId).slice(0, 8);
  return (
    <div className="ch-lv-body" data-hours={hours}>
      <div className="ch-lv-figure">
        <span className={'ch-lv-figure__par ch-num' + (lane.toPar != null && lane.toPar < 0 ? ' is-under' : '')} role="img" aria-label={toParWords(lane.toPar)}>
          {toParText(lane.toPar)}
        </span>
        <span className="ch-lv-figure__side">
          {f.kind === 'stopped' ? (
            <span className="ch-num" data-ch-code="CH-16674">
              {LIVE_COPY.stopped(f.thru)}
            </span>
          ) : (
            <span className="ch-num">{thruText(lane)}</span>
          )}
          {next && (
            <span className="ch-lv-figure__next" data-ch-code="CH-16616">
              {LIVE_COPY.nextHole(next.hole, next.par, next.yds)}
            </span>
          )}
        </span>
      </div>
      {f.kind === 'stale' && (
        <p className="ch-lv-note" data-tone="warn" data-ch-code="CH-16672">
          {LIVE_COPY.lastUpdate(f.minutes)}
        </p>
      )}
      {f.kind === 'quiet' && (
        <p className="ch-lv-note" data-ch-code="CH-16673">
          {LIVE_COPY.noUpdateSince(f.since, hours)}
        </p>
      )}
      {/* A round that is over is on no hole: its card says the rest. */}
      <PaceLine lane={lane} now={now} />
      {next && <CourseRibbon lanes={[lane]} label={`${lane.name}, where they are`} />}
      <RoundLine lane={lane} />
      <LiveScorecard lane={lane} />
      {list.length > 0 && (
        <section className="ch-lv-moments" aria-label={MOMENTS_TITLE} data-ch-code="CH-16617">
          <h3>{MOMENTS_TITLE}</h3>
          <ol>
            {list.map((m) => (
              <li key={m.id}>
                <span>{m.text}</span>
                <time dateTime={m.at} className="ch-num">
                  {clock(formatClock(m.at))}
                </time>
              </li>
            ))}
          </ol>
        </section>
      )}
      <details className="ch-lv-read">
        <summary data-ctl="CTL-P011-007">
          How to read this
          <Icon icon={ChevronDown} size={16} />
        </summary>
        <p>On the card, a plain number is par, a circle is under par and a square is over par. A filled circle is an eagle or better, a filled square a double bogey or worse. In the list of players, a dot is par.</p>
      </details>
      {coach && (msg || qualifierHref) && (
        <div className="ch-lv-actions">
          {msg && (
            <Button data-ctl="CTL-P011-008" variant="secondary" leftIcon={MessageSquare} href={msg}>
              Message {firstName(lane.name)}
            </Button>
          )}
          {qualifierHref && (
            <Button data-ctl="CTL-P011-009" variant="secondary" leftIcon={Flag} href={qualifierHref}>
              Open qualifier
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

/** "Qualifier · Round 2 · Pine Hollow GC". */
const roundLine = (lane: LiveLane): string =>
  [laneSubline(lane).text.split(' · ')[0], lane.roundType === 'qualifier' && lane.qualifierRound != null ? `Round ${lane.qualifierRound}` : null, lane.courseName].filter(Boolean).join(' · ');

/** The sheet (phone, and a window under 1080 px wide). */
export function PlayerLiveSheet({
  lane,
  moments,
  now,
  coach,
  hours,
  onClose,
}: {
  lane: LiveLane | null;
  moments: readonly LiveMoment[];
  now: number | null;
  coach: boolean;
  hours: '12' | '24';
  onClose: () => void;
}) {
  const sub = lane ? roundLine(lane) : '';
  // Opened from a hole's pop-up, the row that opened it is gone by the time this closes: focus goes to the player's own row.
  const last = useRef<string | null>(null);
  useEffect(() => {
    if (lane) last.current = lane.roundId;
  }, [lane]);
  const ownRow = () => (last.current ? document.querySelector<HTMLElement>(`[data-round="${CSS.escape(last.current)}"] .ch-lv-hit`) : null);
  return (
    <Modal open={!!lane} onClose={onClose} title={lane?.name ?? 'Live round'} description={sub} width={520} head="large" fallbackFocus={ownRow}>
      {lane && <PlayerLiveBody lane={lane} moments={moments} now={now} coach={coach} hours={hours} />}
    </Modal>
  );
}

/** What the player is playing, under their name in the desktop panel (the sheet says it in Modal's description). */
export function PlayerPanelHead({ lane }: { lane: LiveLane }) {
  return (
    <p className="ch-lv-panel__line">{roundLine(lane)}</p>
  );
}
