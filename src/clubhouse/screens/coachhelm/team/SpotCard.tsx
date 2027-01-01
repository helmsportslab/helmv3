'use client';
import { pluralWord } from '../../../lib/plural';

import { useRef, useState, type CSSProperties } from 'react';
import { formatSigned } from '../../../lib/format';
import { patternAt, readsAt, stationOrder, type ChStation, type ChTeamBoardData, type ChTeamPlayer } from '../../../data/coachhelm-team-shape';
import { STATION_NAME } from './hole-geometry';
import { Coin, Notice, ReadRow } from './parts';
import { useContentIn, useRowFlip } from './team-motion';
import { SpotFigures, SpotMoving } from './Detail';
import { barScale, spotScales, zeroAt } from './spot-scale';

export { barScale, spotScales, zeroAt };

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
  const zero = zeroAt(scales);
  return (
    <button data-ctl="CTL-P013-247" type="button" className="br tapp is-row" data-p={player.id} data-early={player.early || undefined} onClick={() => onPlayer(player.id)}>
      {name}{' '}
      <span className="bt">
        <i className="z" />
        {/* On the fills' own scale, either side of Tour (TEAM-9). */}
        {teamValue != null && <i className="avg" style={{ left: `${teamValue < 0 ? zero - barScale(teamValue, scales.loss, scales.gain) * zero : zero + barScale(teamValue, scales.loss, scales.gain) * (100 - zero)}%` }} />}
        <i className={`bf ${loss ? 'l' : 'g'}${player.early ? ' early' : ''}`} style={{ transform: `scaleX(${barScale(v, scales.loss, scales.gain)})` }} />
      </span>{' '}
      <span className={'bv ch-num' + (loss ? '' : Math.abs(v) < 0.05 ? ' is-even' : ' g')}>{formatSigned(v)}</span>
    </button>
  );
}

/** The first reads and shared patterns a spot lists; the rest open in place. */
const READS_SHOWN = 4;
const PATTERNS_SHOWN = 2;

/** A pattern's step without the writer's own label, which the line's words already say. */
const stepWords = (next: string) => {
  const t = next.replace(/^Recommended:\s*/i, '');
  return t.charAt(0).toUpperCase() + t.slice(1);
};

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
  useContentIn(card, station, '.ch, .spf, .subh, .rds, .pat, .nopat, .mov .nordss');
  const status = data.patternsStatus ?? 'ok';
  // Held by spot, so another spot opens with its own first reads.
  const [allReads, setAllReads] = useState<ChStation | null>(null);
  const [allPatterns, setAllPatterns] = useState<ChStation | null>(null);
  const shownReads = allReads === station ? reads : reads.slice(0, READS_SHOWN);
  const shownPatterns = allPatterns === station ? patterns : patterns.slice(0, PATTERNS_SHOWN);
  return (
    <section ref={card} className="card spot" data-spot="" data-ch-team-card="spot" aria-label={STATION_NAME[station]}>
      <div className="ch">
        <h2>{STATION_NAME[station]}</h2>
        <span className="meta">
          {teamValue == null ? 'Not measured' : `${formatSigned(teamValue)} a round${rank === 0 && teamValue < 0 ? ' · biggest leak' : ''}`}
        </span>
      </div>
      <div className="spl">
        <div className="spl-l" style={{ '--ch-spot-zero': zeroAt(scales) / 100 } as CSSProperties}>
          <SpotFigures players={list} station={station} />
          {!rows.length && <p className="nordss">No player has enough rounds here yet.</p>}
          <div className="bars">
            {rows.map((p) => (
              <BarRow key={p.id} player={p} station={station} teamValue={teamValue} scales={scales} onPlayer={onPlayer} />
            ))}
          </div>
          {rows.length > 0 && (
            // With Tour near the left, the average's key moves to the right end, so the two never print over each other.
            <div className={'axis' + (zeroAt(scales) < 60 ? ' is-left' : '')}>
              <span className="axis__team">
                <i aria-hidden="true" />
                Team average
              </span>
              <span>
                <i className="tourkey" aria-hidden="true" />
                Tour
              </span>
            </div>
          )}
          {rows.length > 0 && <SpotMoving players={list} station={station} onPlayer={onPlayer} />}
        </div>
        <div className="spl-r">
          <div className="subh">
            What CoachHelm sees here · {reads.length} open {pluralWord(reads.length, 'read', 'reads')}
          </div>
          <div className="rds">
            {shownReads.map(({ player, read }) => (
              <ReadRow key={read.id} player={player} read={read} onOpen={onRead} drill />
            ))}
            {!reads.length && <p className="nordss">No open reads here yet. CoachHelm reads a spot once a player has enough rounds to stand behind it.</p>}
          </div>
          {reads.length > READS_SHOWN && (
            <button data-ctl="CTL-P013-448" type="button" className="more" aria-expanded={allReads === station} onClick={() => setAllReads((v) => (v === station ? null : station))}>
              {allReads === station ? 'Show fewer' : `Show all ${reads.length} reads`}
            </button>
          )}
          {status === 'failed' ? (
            <div className="nopat" role="status">
              <Notice title="This part didn’t load" onRetry={onRetry} />
            </div>
          ) : patterns.length ? (
            <>
            {shownPatterns.map((row) => (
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
                  {row.strokes ? ` · ${row.strokes}` : ''}
                </span>
                {row.next && (
                  <span>
                    <strong>Common step:</strong> {stepWords(row.next)}
                  </span>
                )}
              </div>
            ))}
            {patterns.length > PATTERNS_SHOWN && (
              <button data-ctl="CTL-P013-449" type="button" className="more" aria-expanded={allPatterns === station} onClick={() => setAllPatterns((v) => (v === station ? null : station))}>
                {allPatterns === station ? 'Show fewer' : `Show all ${patterns.length} shared patterns`}
              </button>
            )}
            </>
          ) : (
            <p className="nopat">No shared pattern here yet. CoachHelm needs three players with the same step before it calls one.</p>
          )}
        </div>
      </div>
    </section>
  );
}
