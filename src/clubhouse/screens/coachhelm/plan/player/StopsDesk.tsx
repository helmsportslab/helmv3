'use client';

import { useState } from 'react';
import type { ScoredDrill } from '@/lib/golf/practice-scores';
import { DrillCard } from '../../../practice/DrillSheet';
import { wholeFacts } from '../../../practice/facts';
import { ScoresNote, StopScore, StopScoreMark, type PlayerScoring } from '../../../practice/ScoreEntry';
import type { PlayerStop } from './PlayerPractice';

const PANE = 'ch-cpv-stop-pane';
const whose = (s: PlayerStop) => (s.kind === 'own' ? 'Your own work' : s.kind === 'team' ? 'Everyone' : null);

function When({ stop }: { stop: PlayerStop }) {
  if (stop.now) return <span className="now">Now</span>;
  if (stop.next) return <span className="nx">Next</span>;
  return null;
}

/**
 * PRAC-C31: a player's stops on a computer. Their stops down the left, the chosen one on the right with its drill as the coach
 * published it and its score. It follows practice (the stop on now, else the next) until they choose a stop or start on its score.
 */
export function StopsDesk({ stops, scoring, scored }: { stops: PlayerStop[]; scoring: PlayerScoring | null; /** The scored drill each stop takes, by its place in the list. */ scored: ReadonlyMap<number, ScoredDrill> }) {
  const [picked, setPicked] = useState<number | null>(null);
  const live = stops.findIndex((s) => s.now);
  const next = stops.findIndex((s) => s.next);
  const shown = picked != null && picked < stops.length ? picked : live >= 0 ? live : Math.max(next, 0);
  // A touch or the keyboard in the pane is a choice too, so the clock never changes the stop under a score being typed.
  const hold = () => setPicked(shown);
  return (
    <>
      <section className="art" aria-label="Your stops">
        {stops.map((s, i) => (
          <button data-ctl="CTL-P013-352" type="button" className={'stop is-pick' + (s.kind === 'own' ? ' is-own' : '') + (i === shown ? ' is-sel' : '')} key={`${s.startsAt ?? s.time}:${i}`} data-kind={s.kind} aria-current={i === shown ? 'true' : undefined} aria-controls={PANE} onClick={() => setPicked(i)}>
            <span className="tm ch-num">{s.time}</span>
            <span className="is-words">
              <span className="pl">{s.place}</span>
              <span className="dr">{s.drill ? s.drill.name : wholeFacts(s.line)}</span>
              {scoring && scored.has(i) && <StopScoreMark scoring={scoring} drill={scored.get(i)!} />}
            </span>
            <When stop={s} />
          </button>
        ))}
      </section>
      <section className="ch-cpv-ply__pane" id={PANE} aria-label="The stop you chose" onFocusCapture={hold} onPointerDownCapture={hold}>
        {/* Every stop's side stays, hidden, so a score typed at one is there after a look at another. */}
        {stops.map((s, i) => (
          <div className="ch-prc-dpane" key={`${s.startsAt ?? s.time}:${i}`} hidden={i !== shown}>
            <div className="ch-prc-dpane__h">
              <p className="is-when ch-num">
                {s.time} <When stop={s} />
              </p>
              <h2>{s.place}</h2>
              {s.line && <p>{wholeFacts(s.line)}</p>}
              {whose(s) && <p>{whose(s)}</p>}
            </div>
            {s.drill && <DrillCard drill={s.drill} />}
            {scoring && scored.has(i) && (
              <>
                <StopScore scoring={scoring} drill={scored.get(i)!} named={!s.drill} />
                {i === shown && <ScoresNote opens={scoring.opens} />}
              </>
            )}
          </div>
        ))}
      </section>
    </>
  );
}
