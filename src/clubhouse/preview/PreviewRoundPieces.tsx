'use client';

import { useState } from 'react';
import type { CorrectableHole, RoundCorrection } from '@/lib/golf/round-correction/types';
import type { ShotRecord } from '@/lib/types/golf';
import type { ChReviewHole } from '../data/round-review-shape';
import { useChPhone } from '../lib/use-phone';
import { CoachNote } from '../screens/rounds/CoachNote';
import { CorrectHole, CorrectionSheet, HoleWaiting, MissedPenaltySheet } from '../screens/rounds/CorrectHole';
import { RoundCorrections } from '../screens/rounds/RoundCorrections';
import { flow, turningStretch } from '../screens/rounds/round-insights';
import { RoundSays, saysFigures } from '../screens/rounds/RoundSays';
import { PuttingViz, ScoreFlow, ShotTrail, TeeToGreen } from '../screens/rounds/RoundZones';
import { shotLine } from '../screens/rounds/track/labels';
import { Segmented } from '../ui/Segmented';
import { Tile } from '../ui/Tile';
import { PREVIEW_REVIEW, PREVIEW_REVIEW_NINE, PREVIEW_REVIEW_STRESS } from './fixtures-round-review';
import '../styles/rounds.css';
import '../styles/rounds-frame.css';
import '../styles/tile.css';

const NOTE = 'Good patience after the bogey on 2. The two par 5s on the back are the ones to look at: lay up to a full wedge and let the putter do the work.';
const noop = () => undefined;

const shot = (n: number, over: Partial<ShotRecord>): ShotRecord => ({ shotNumber: n, shotType: 'approach', clubType: 'non_driver', lieBefore: 'fairway', distanceToHoleBefore: 100, distanceUnitBefore: 'yards', result: 'fairway', distanceToHoleAfter: 50, distanceUnitAfter: 'yards', shotDistance: 50, isPenalty: false, ...over });
const SHOTS: ShotRecord[] = [
  shot(1, { shotType: 'tee', lieBefore: 'tee', distanceToHoleBefore: 532, distanceToHoleAfter: 245, shotDistance: 287 }),
  shot(2, { distanceToHoleBefore: 245, distanceToHoleAfter: 74, shotDistance: 171 }),
  shot(3, { distanceToHoleBefore: 74, distanceToHoleAfter: 22, shotDistance: 52 }),
  shot(4, { shotType: 'around_green', distanceToHoleBefore: 22, result: 'green', distanceToHoleAfter: 28, distanceUnitAfter: 'feet', shotDistance: 20 }),
  shot(5, { shotType: 'putting', clubType: 'putter', lieBefore: 'green', distanceToHoleBefore: 28, distanceUnitBefore: 'feet', result: 'green', distanceToHoleAfter: 3, distanceUnitAfter: 'feet', shotDistance: 25 }),
  shot(6, { shotType: 'putting', clubType: 'putter', lieBefore: 'green', distanceToHoleBefore: 3, distanceUnitBefore: 'feet', result: 'hole', distanceToHoleAfter: 0, distanceUnitAfter: 'feet', shotDistance: 3 }),
];
const HOLE: CorrectableHole = { number: 7, par: 5, yardage: 532, score: 6, shots: SHOTS, seen: { shotIds: [], corrections: 0 } };

/** The masthead's line with the switch that draws another round under it, and the pictures inside the round's cards. */
function Charts({ holes, player }: { holes: ChReviewHole[]; player: boolean }) {
  const [at, setAt] = useState(Math.min(7, holes.length));
  const [under, setUnder] = useState<'none' | 'average' | 'best'>('none');
  const cum = (step: number) => holes.map((_, i) => Math.round((i + 1) * step * 10) / 10);
  const hole = holes[at - 1]!;
  return (
    <>
      <div style={{ display: 'grid', gap: 'var(--ch-space-3)', padding: 'var(--ch-space-5)', borderRadius: 'var(--ch-radius-card)', background: 'var(--ch-feature-bg)' }}>
        <ScoreFlow
          on="green"
          holes={holes}
          outScore={37}
          outToPar={1}
          inScore={37}
          inToPar={1}
          selected={at}
          turning={turningStretch(flow(holes))}
          ghost={under === 'none' ? null : { cum: cum(under === 'average' ? 0.21 : -0.05), spoken: `${under} here` }}
          onPick={setAt}
        />
        <Segmented on="green" label="Draw under this round" value={under} onChange={setUnder} options={[{ value: 'none', label: 'None' }, { value: 'average', label: 'Average here' }, { value: 'best', label: 'Best here' }]} />
      </div>
      <div className="ch-ch-cols">
        <div className="ch-ch-col">
          <Tile title={`Hole ${at}`}>
            <ShotTrail hole={hole} />
            {player && <CorrectHole roundId="preview" hole={at} waits={false} />}
          </Tile>
          <Tile title="Tee to green">
            <TeeToGreen holes={holes} />
          </Tile>
        </div>
        <div className="ch-ch-col">
          <Tile title="Putting">
            <PuttingViz holes={holes} />
          </Tile>
          <RoundSays figures={saysFigures({ holes, startHole: null, usual: null, nine: holes.length === 9, who: player ? null : 'Jonah' })} />
        </div>
      </div>
    </>
  );
}

function Note({ state, player }: { state: string; player: boolean }) {
  const has = state === 'noted' || state === 'long';
  const props = { roundId: 'preview', note: has ? (state === 'long' ? `${NOTE} `.repeat(6).trim() : NOTE) : null, error: state === 'failed', canWrite: !player, playerFirst: 'Jonah' };
  return (
    <>
      <CoachNote {...props} />
      <div className="ch-ch-cols">
        <CoachNote {...props} />
        <RoundCorrections corrections={[asked('applied')]} viewer={player ? 'player' : 'coach'} />
      </div>
    </>
  );
}

const asked = (status: RoundCorrection['status'], over: Partial<RoundCorrection> = {}): RoundCorrection => ({ id: `preview-${status}-${over.holeNumber ?? 7}`, holeNumber: 7, status, scoreBefore: 6, scoreAfter: 5, askedAt: '2026-10-15T13:20:00Z', decidedAt: null, ...over });

/** state= waiting | answered | kept | same | many | nobody (a former player's round, which nobody here can answer). */
function Corrections({ state, player }: { state: string; player: boolean }) {
  const list: RoundCorrection[] =
    state === 'answered' ? [asked('applied')]
    : state === 'kept' ? [asked('declined')]
    : state === 'same' ? [asked('applied', { scoreAfter: 6 })]
    : state === 'many' ? [asked('applied', { holeNumber: 2 }), asked('declined', { holeNumber: 11, scoreBefore: 4, scoreAfter: 3 }), asked('waiting', { holeNumber: 13 }), asked('waiting')]
    : [asked('waiting')];
  return (
    <div className="ch-ch-cols">
      <RoundCorrections corrections={list} viewer={state === 'nobody' ? null : player ? 'player' : 'coach'} holes={PREVIEW_REVIEW.holes} playerFirst="Jonah" />
      <CoachNote roundId="preview" note={null} canWrite={!player} playerFirst="Jonah" />
    </div>
  );
}

/** state= ready | event | missing | open | loading | failed. */
function Fix({ state }: { state: string }) {
  if (state === 'loading' || state === 'failed') return <HoleWaiting open onClose={noop} hole={7} waits={false} failed={state === 'failed' ? 'The hole didn’t load' : null} onRetry={noop} />;
  const hole = state === 'missing' ? { ...HOLE, score: 7 } : state === 'open' ? { ...HOLE, shots: SHOTS.slice(0, 5) } : HOLE;
  return <CorrectionSheet roundId="preview" hole={hole} waits={state === 'event'} open onClose={noop} onSaved={noop} onReload={noop} />;
}

export function PreviewRoundPieces({ view = 'charts', state = '', player }: { view?: string; state?: string; player: boolean }) {
  const phone = useChPhone();
  return (
    <main className={phone ? 'ch-rv is-phone' : 'ch-rv'}>
      <div className="ch-ch" style={{ width: '100%', margin: 0, padding: 0 }}>
        {view === 'note' ? (
          <Note state={state} player={player} />
        ) : view === 'corrections' ? (
          <Corrections state={state} player={player} />
        ) : view === 'fix' ? (
          <Fix state={state} />
        ) : view === 'penalty' ? (
          <MissedPenaltySheet open shots={SHOTS} line={(s) => shotLine(s, 'yards')} onClose={noop} onAdd={noop} />
        ) : (
          <Charts holes={state === 'nine' ? PREVIEW_REVIEW_NINE.holes : state === 'long' ? PREVIEW_REVIEW_STRESS.holes : PREVIEW_REVIEW.holes} player={player} />
        )}
      </div>
    </main>
  );
}
