'use client';
import { pluralWord } from '../../../lib/plural';

import { useRef } from 'react';
import { formatSigned } from '../../../lib/format';
import { patternAt, readsAt, stationOrder, type ChStation, type ChTeamBoardData, type ChTeamPlayer } from '../../../data/coachhelm-team-shape';
import { STATION_NAME } from './hole-geometry';
import { Coin, Notice, ReadRow } from './parts';
import { useContentIn, useRowFlip } from './team-motion';

const ZERO_AT = 84;
const LOSS_SCALE = 1.3;
const GAIN_SCALE = 0.25;

/**
 * A loss fills the 84% to the left of Tour and a gain the 16% to the right (AC-SPOT-03). The full length is the card's own
 * largest loss (or gain), never less than 1.30 (0.25): with a fixed 1.30, a real team at −2.0 to −4.4 drew every bar the same
 * length, so the card said nothing (owner's preview, 11 Nov 2026).
 */
export const barScale = (v: number, lossScale = LOSS_SCALE, gainScale = GAIN_SCALE): number => (v < 0 ? Math.min(Math.abs(v) / lossScale, 1) : Math.min(v / gainScale, 1));

/** The two full lengths for one card: its largest loss and gain, team average included, floored at the design's 1.30 and 0.25. */
export function spotScales(values: number[]): { loss: number; gain: number } {
  return { loss: Math.max(LOSS_SCALE, ...values.map((v) => -v)), gain: Math.max(GAIN_SCALE, ...values) };
}

function BarRow({ player, station, teamValue, scales, onPlayer }: { player: ChTeamPlayer; station: ChStation; teamValue: number | null; scales: { loss: number; gain: number }; onPlayer: (id: string) => void }) {
  const leg = player.legs[station];
  const v = leg.strokes;
  // Named by what it shows (MAC-09, SWP-04: Voice Control): the first name on the row, the rest of the name for a screen
  // reader only, then the figure. No aria-label to disagree with the face.
  const rest = player.name.startsWith(player.first) ? player.name.slice(player.first.length).trim() : '';
  const name = (
    <span className="bn">
      <Coin player={player} small />
      {player.first}
      {rest && <span className="ch-sr-only"> {rest}</span>}
    </span>
  );
  if (v == null)
    return (
      <button data-ctl="CTL-P013-246" type="button" className="br tapp" data-p={player.id} onClick={() => onPlayer(player.id)}>
        {name}{' '}
        <span className="bmiss">{leg.missing ?? <span className="ch-sr-only">not measured</span>}</span>
        <span className="bv is-none" aria-hidden="true">—</span>
      </button>
    );
  const loss = v < 0;
  return (
    <button data-ctl="CTL-P013-247" type="button" className="br tapp is-row" data-p={player.id} data-early={player.early || undefined} onClick={() => onPlayer(player.id)}>
      {name}{' '}
      <span className="bt">
        <i className="z" />
        {/* On the fills' own scale, either side of Tour (TEAM-9). */}
        {teamValue != null && <i className="avg" style={{ left: `${teamValue < 0 ? ZERO_AT - barScale(teamValue, scales.loss, scales.gain) * ZERO_AT : ZERO_AT + barScale(teamValue, scales.loss, scales.gain) * (100 - ZERO_AT)}%` }} />}
        <i className={`bf ${loss ? 'l' : 'g'}${player.early ? ' early' : ''}`} style={{ transform: `scaleX(${barScale(v, scales.loss, scales.gain)})` }} />
      </span>{' '}
      <span className={'bv ch-num' + (loss ? '' : Math.abs(v) < 0.05 ? ' is-even' : ' g')}>{formatSigned(v)}</span>
    </button>
  );
}

/** One spot on the hole: bars worst first, the reads in the feed's order, the shared pattern or why there isn't one (AC-SPOT). */
export function SpotCard({
  data,
  station,
  onRead,
  onPlayer,
  onRetry,
}: {
  data: ChTeamBoardData;
  station: ChStation;
  onRead: (id: string) => void;
  onPlayer: (id: string) => void;
  onRetry?: () => void;
}) {
  const list = data.players.list;
  const teamValue = data.stations[station].team;
  const rank = stationOrder(data.stations).indexOf(station);
  // Players with a figure here (AC-SPOT-02); one with no figure has nothing to draw on the bar.
  const rows = list.filter((p) => p.legs[station].strokes != null).sort((a, b) => (a.legs[station].strokes as number) - (b.legs[station].strokes as number));
  const scales = spotScales([...rows.map((p) => p.legs[station].strokes as number), ...(teamValue != null ? [teamValue] : [])]);
  const reads = readsAt(list, station);
  const patterns = patternAt(data.patterns, station);
  const names = new Map(list.map((p) => [p.id, p]));
  const card = useRef<HTMLElement | null>(null);
  useRowFlip(card, station);
  useContentIn(card, station, '.ch, .subh, .rds, .pat, .nopat');
  const status = data.patternsStatus ?? 'ok';
  return (
    <section ref={card} className="card spot" data-spot="" data-ch-team-card="spot" aria-label={STATION_NAME[station]}>
      <div className="ch">
        <h4>{STATION_NAME[station]}</h4>
        <span className="meta">
          {teamValue == null ? 'Not measured' : `${formatSigned(teamValue)} a round${rank === 0 && teamValue < 0 ? ' · biggest leak' : ''}`}
        </span>
      </div>
      <div className="spl">
        <div className="spl-l">
          {!rows.length && <p className="nordss">No player has enough rounds here yet.</p>}
          <div className="bars">
            {rows.map((p) => (
              <BarRow key={p.id} player={p} station={station} teamValue={teamValue} scales={scales} onPlayer={onPlayer} />
            ))}
          </div>
          {rows.length > 0 && (
            <div className="axis">
              <span className="axis__team">
                <i aria-hidden="true" />
                Team average
              </span>
              <span>Tour</span>
            </div>
          )}
        </div>
        <div className="spl-r">
          <div className="subh">
            What CoachHelm sees here · {reads.length} open {pluralWord(reads.length, 'read', 'reads')}
          </div>
          <div className="rds">
            {reads.map(({ player, read }) => (
              <ReadRow key={read.id} player={player} read={read} onOpen={onRead} />
            ))}
            {!reads.length && <p className="nordss">No open reads here yet. CoachHelm reads a spot once a player has enough rounds to stand behind it.</p>}
          </div>
          {status === 'failed' ? (
            <div className="nopat" role="status">
              <Notice title="This part didn’t load" onRetry={onRetry} />
            </div>
          ) : patterns.length ? (
            patterns.map((row) => (
              <div className="pat" key={row.id}>
                <div className="pc">
                  {(row.memberIds ?? []).map((id) => {
                    const p = names.get(id);
                    return p ? <Coin key={id} player={p} small /> : null;
                  })}
                </div>
                <b className="ch-num">{row.title}</b>
                <span>
                  {row.members}
                  {row.next ? ` · common step: ${row.next}` : ''}
                </span>
              </div>
            ))
          ) : (
            <p className="nopat">No shared pattern here yet. CoachHelm needs three players with the same step before it calls one.</p>
          )}
        </div>
      </div>
    </section>
  );
}
