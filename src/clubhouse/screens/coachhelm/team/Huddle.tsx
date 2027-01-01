'use client';

import { ChartScatter } from 'lucide-react';
import { BrassSeat } from '../../../ui/Brass';
import { ChartValues } from '../../../ui/charts/ChartValues';
import { ChartText } from '../../../ui/charts/ChartText';
import { formatSigned, MINUS } from '../../../lib/format';
import { pluralWord } from '../../../lib/plural';
import { initials } from '../../../lib/names';
import { huddlePoint, STATIONS, type ChStation, type ChTeamBoardData, type ChTeamPlayer } from '../../../data/coachhelm-team-shape';
import { coinYear } from './TeamHole';
import { STATION_SHORT } from './hole-geometry';

const W = 320;
const H = 262;
const L = 36;
const R = 12;
const T = 16;
const B = 40;
/** A coin's tap circle: 44 across. */
const HIT = 22;

/**
 * Starts at −1.8 to +0.2 and widens in steps of 0.5 so no coin is clipped (AC-HUDDLE-01). A coin's 44 tap circle stays in the
 * drawing too (TEAM-1): on a wide range the data's 0.15 is only a few points, so a coin at the top or right edge put its circle
 * past the chart's box. Those two edges are the range's high end (the left and bottom keep the axis margins), so it widens there.
 */
export function huddleRange(points: ReadonlyArray<{ x: number; y: number }>): { lo: number; hi: number } {
  let lo = -1.8;
  let hi = 0.2;
  const pad = 0.15;
  for (const p of points) {
    while (Math.min(p.x, p.y) - pad < lo) lo -= 0.5;
    while (Math.max(p.x, p.y) + pad > hi) hi += 0.5;
  }
  const pastEdge = () => points.some((p) => L + ((p.x - lo) / (hi - lo)) * (W - L - R) > W - HIT || T + ((hi - p.y) / (hi - lo)) * (H - T - B) < HIT);
  for (let i = 0; i < 20 && pastEdge(); i++) hi += 0.5;
  return { lo, hi };
}

/**
 * The vertical window: the data's own scoring range, the Tour line and the plot's edges kept, so a team that is all behind on
 * scoring isn't drawn as a short strip under a wide empty plot (R-1). At least 1.2 tall so a tight team doesn't read as spread.
 */
export function huddleYRange(ys: ReadonlyArray<number>): { lo: number; hi: number } {
  const pad = 0.15;
  let lo = Math.min(0, ...ys) - pad;
  let hi = Math.max(0.2, ...ys.map((y) => y + pad));
  if (hi - lo < 1.2) lo = hi - 1.2;
  // A coin's tap circle stays inside the drawing at the top; the bottom keeps the coin above the axis.
  const room = (v: number) => (hi - v) / (hi - lo);
  for (let i = 0; i < 20 && ys.some((y) => T + room(y) * (H - T - B) < HIT || T + room(y) * (H - T - B) > H - B - HIT); i++) {
    if (ys.some((y) => T + room(y) * (H - T - B) < HIT)) hi += 0.25;
    else lo -= 0.25;
  }
  return { lo, hi };
}

/** Coordinates are rendered rounded: trig-free maths still differs in the last digit between Node and Safari (hydration mismatch, 18 Nov). */
export const r2 = (v: number) => Math.round(v * 100) / 100;

/** Whole strokes inside a window, every second one once there would be more than five. */
export function ticksOf(lo: number, hi: number): number[] {
  const step = hi - lo > 5 ? 2 : 1;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) out.push(v === 0 ? 0 : v);
  return out;
}
const tickWords = (v: number) => (v === 0 ? '0' : `${v < 0 ? MINUS : '+'}${Math.abs(v)}`);

/** A coin's drawn radius. */
const COIN = 13;

/**
 * Where a drawn coin may sit: clear of the axes on the left and bottom, and at the top and right far enough in that its 44 tap circle
 * stays in the drawing, as huddleRange keeps the true points (TEAM-1). A coin drawn apart could be pushed up to the plot's own edge,
 * which put its tap circle past the box, where the SVG clips it (presentation gate, team-long).
 */
export const COIN_BOUNDS = { x0: L + COIN, x1: W - HIT, y0: HIT, y1: H - B - COIN } as const;

/**
 * Coins that land on one another (two players with the same figures, or within a coin's width) are drawn apart: each pair closer than
 * two radii is pushed along the line between them, at most 14 from the true point, and kept inside the plot. The data and the
 * tap circle's meaning don't change: the coin is a hair off, not a different figure (L-024).
 */
export function spreadCoins(pts: ReadonlyArray<{ x: number; y: number }>, bounds: { x0: number; x1: number; y0: number; y1: number }): { x: number; y: number }[] {
  const MAX = 14;
  const gap = COIN * 2 + 1;
  const out = pts.map((p) => ({ ...p }));
  for (let pass = 0; pass < 24; pass++) {
    let moved = false;
    for (let i = 0; i < out.length; i++) {
      for (let j = i + 1; j < out.length; j++) {
        const a = out[i]!;
        const b = out[j]!;
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        // sqrt, not hypot: hypot's last digit differs between Node and JavaScriptCore.
        let d = Math.sqrt(dx * dx + dy * dy);
        if (d >= gap) continue;
        if (d < 0.01) {
          dx = 1;
          dy = 0;
          d = 1;
        }
        const push = (gap - d) / 2;
        const ux = dx / d;
        const uy = dy / d;
        a.x -= ux * push;
        a.y -= uy * push;
        b.x += ux * push;
        b.y += uy * push;
        moved = true;
      }
    }
    for (let i = 0; i < out.length; i++) {
      const o = out[i]!;
      const t = pts[i]!;
      o.x = Math.min(bounds.x1, Math.max(bounds.x0, Math.min(t.x + MAX, Math.max(t.x - MAX, o.x))));
      o.y = Math.min(bounds.y1, Math.max(bounds.y0, Math.min(t.y + MAX, Math.max(t.y - MAX, o.y))));
    }
    if (!moved) break;
  }
  return out.map((o) => ({ x: r2(o.x), y: r2(o.y) }));
}

/**
 * Only unresolved collisions need callouts. Pick the nearest free grid position
 * deterministically, retaining the original data point at the end of a leader.
 */
export function separateCluster(points: ReadonlyArray<{ x: number; y: number }>) {
  const placed: { x: number; y: number }[] = [];
  const { x0, x1, y0, y1 } = COIN_BOUNDS;
  const free = (x: number, y: number) => placed.every((p) => (x - p.x) ** 2 + (y - p.y) ** 2 >= (HIT + COIN) ** 2);
  for (const point of points) {
    let next = point;
    if (!free(point.x, point.y)) {
      let nearest = Infinity;
      for (let y = y0; y <= y1; y += 4) {
        for (let x = x0; x <= x1; x += 4) {
          const distance = (point.x - x) ** 2 + (point.y - y) ** 2;
          if (distance < nearest && free(x, y)) {
            next = { x, y };
            nearest = distance;
          }
        }
      }
    }
    placed.push(next);
  }
  return placed;
}

/** Where a player stood over their first 10 rounds this season, when the board carries that window (`first10`: twenty or more counted season rounds, 02-PLAN 9.2 B). */
function firstPoint(p: ChTeamPlayer): { x: number; y: number } | null {
  const f = p.first10;
  if (!f || f.tee == null || f.approach == null || f.short_game == null || f.putting == null) return null;
  return { x: f.tee + f.approach, y: f.short_game + f.putting };
}

/** Ball striking against scoring. A player with a first-10 window trails a line from there to now, drawn at rest (Q-153); the legend names the line only when one is drawn. */
export function Huddle({ data, onPlayer }: { data: ChTeamBoardData; onPlayer: (id: string) => void }) {
  const list = data.players.list;
  const plotted = list.map((p) => ({ p, at: huddlePoint(p) })).filter((x): x is { p: ChTeamPlayer; at: { x: number; y: number } } => !!x.at);
  const missing = list.filter((p) => !huddlePoint(p));
  if (!plotted.length && !missing.length) return null;
  const trails = plotted.map(({ p, at }) => ({ p, at, from: firstPoint(p) })).filter((t): t is { p: ChTeamPlayer; at: { x: number; y: number }; from: { x: number; y: number } } => !!t.from);
  const { lo, hi } = huddleRange([...plotted.map((x) => x.at), ...trails.map((t) => t.from)]);
  const X = (v: number) => r2(L + ((v - lo) / (hi - lo)) * (W - L - R));
  const yr = huddleYRange([...plotted.map((x) => x.at.y), ...trails.map((t) => t.from.y)]);
  const Y = (v: number) => r2(T + ((yr.hi - v) / (yr.hi - yr.lo)) * (H - T - B));
  const anchors = plotted.map(({ at }) => ({ x: X(at.x), y: Y(at.y) }));
  const drawn = separateCluster(spreadCoins(anchors, COIN_BOUNDS));
  const st = data.stations;
  // A station nobody has a figure for isn't zero, so its average isn't drawn on the Tour line (FID-TEAM-17).
  const as = st.tee.team == null || st.approach.team == null ? null : st.tee.team + st.approach.team;
  const ac = st.short_game.team == null || st.putting.team == null ? null : st.short_game.team + st.putting.team;
  const labelWide = (t: string) => t.length * 12 * 0.54;
  const clear = (x: number, y: number, t: string) => !drawn.some((p) => p.x + COIN > x && p.x - COIN < x + labelWide(t) && p.y + COIN > y && p.y - COIN < y + 14);
  // The Tour lines' one label: the first end of a line where no coin stands.
  const spots = [
    { x: W - R, y: Y(0) - 5, left: W - R - labelWide('Tour'), top: Y(0) - 16, anchor: 'end' },
    { x: L + 5, y: Y(0) - 5, left: L + 5, top: Y(0) - 16, anchor: 'start' },
    { x: X(0) - 5, y: T + 10, left: X(0) - 5 - labelWide('Tour'), top: T - 2, anchor: 'end' },
    { x: X(0) + 5, y: T + 10, left: X(0) + 5, top: T - 2, anchor: 'start' },
  ] as const;
  // A corner's words belong to one side of Tour, so they shorten before they cross its line.
  const scores = L + 8 + labelWide('Scores well, strikes poorly') < X(0) - 4 ? 'Scores well, strikes poorly' : 'Scores well';
  const leaks = W - R - 6 - labelWide('Strikes well, leaks scoring') > X(0) + 4 ? 'Strikes well, leaks scoring' : 'Leaks scoring';
  const tour = spots.find((s) => clear(s.left, s.top, 'Tour')) ?? spots[0];
  // As the figures print: a value that rounds to 0.0 is level.
  const tenths = (v: number) => Math.round(v * 10);
  const ahead = plotted.filter(({ at }) => tenths(at.x) > 0 && tenths(at.y) > 0).length;
  const behind = plotted.filter(({ at }) => tenths(at.x) < 0 && tenths(at.y) < 0).length;
  // Inside the plot, under the Tour line it would otherwise strike through (R-1).
  const qy = Math.max(T + 16, Y(0) + 18);
  const firstMissing = (p: ChTeamPlayer): ChStation | undefined => STATIONS.find((s) => p.legs[s].strokes == null);
  return (
    <section className="card huddle" data-ch-team-card="huddle" aria-label="The huddle">
      <div className="ch">
        <BrassSeat icon={ChartScatter} />
        <h2>The huddle</h2>
        <span className="meta">Strokes to Tour a round</span>
      </div>
      {plotted.length > 1 && (
        <p className="huds ch-num">
          <b>{ahead}</b> {pluralWord(ahead, 'player', 'players')} ahead of Tour on both, <b>{behind}</b> behind on both.
        </p>
      )}
      <div className="hud">
        {/* A named group, not an image: an image's children are hidden from a screen reader, and the coins are buttons (SWP-10, as F-0007 for the hole). */}
        <svg className="hudsvg" viewBox={`0 0 ${W} ${H}`} role="group" aria-label="Huddle chart: ball striking against scoring for each player.">
          <line className="ax" x1={L} x2={W - R} y1={H - B} y2={H - B} />
          <line className="ax" x1={L} x2={L} y1={T} y2={H - B} />
          <line className="tour" x1={X(0)} x2={X(0)} y1={T} y2={H - B} />
          <line className="tour" x1={L} x2={W - R} y1={Y(0)} y2={Y(0)} />
          <ChartText className="tl" size={12} x={tour.x} y={tour.y} textAnchor={tour.anchor}>
            Tour
          </ChartText>
          {ticksOf(lo, hi).map((v) => (
            <ChartText key={`x${v}`} className="tk ch-num" size={12} x={X(v)} y={H - B + 14} textAnchor="middle">
              {tickWords(v)}
            </ChartText>
          ))}
          {ticksOf(yr.lo, yr.hi).map((v) => (
            <ChartText key={`y${v}`} className="tk ch-num" size={12} x={L - 5} y={Y(v) + 4} textAnchor="end">
              {tickWords(v)}
            </ChartText>
          ))}
          {as != null && <line className="avg" x1={X(as)} x2={X(as)} y1={T} y2={H - B} />}
          {ac != null && <line className="avg" x1={L} x2={W - R} y1={Y(ac)} y2={Y(ac)} />}
          {/* Against the plot's own edges, whatever the averages are, and only where no coin stands (TEAM-14). */}
          {L + 8 + labelWide(scores) < X(0) - 4 && clear(L + 8, qy - 12, scores) && (
            <ChartText className="q" size={12} x={L + 8} y={qy}>
              {scores}
            </ChartText>
          )}
          {clear(L + 6, H - B - 20, 'Behind on both') && (
            <ChartText className="q" size={12} x={L + 6} y={H - B - 8}>
              Behind on both
            </ChartText>
          )}
          {W - R - 6 - labelWide(leaks) > X(0) + 4 && clear(W - R - 6 - labelWide(leaks), H - B - 20, leaks) && (
            <ChartText className="q" size={12} x={W - R - 6} y={H - B - 8} textAnchor="end">
              {leaks}
            </ChartText>
          )}
          <ChartText className="axl" size={12} x={(L + W - R) / 2} y={H - 8} textAnchor="middle">
            Ball striking: tee and approach
          </ChartText>
          <ChartText className="axl" size={12} transform={`translate(12 ${(T + H - B) / 2}) rotate(-90)`} textAnchor="middle">
            Scoring: short game, putting
          </ChartText>
          {trails.map(({ p, at, from }) => (
            <g key={p.id} className="trailg" data-year={coinYear(p.classYear) ?? undefined} data-ch-team-trail={p.id}>
              <circle className="ghost" cx={X(from.x)} cy={Y(from.y)} r={4} />
              <line className="trail" x1={X(from.x)} y1={Y(from.y)} x2={X(at.x)} y2={Y(at.y)} />
            </g>
          ))}
          {anchors.map((a, i) => {
            const coin = drawn[i]!;
            if ((coin.x - a.x) ** 2 + (coin.y - a.y) ** 2 <= COIN ** 2) return null;
            return (
              <g key={plotted[i]!.p.id} className="ch-huddle-leader" aria-hidden="true">
                <line x1={a.x} y1={a.y} x2={coin.x} y2={coin.y} />
                <circle cx={a.x} cy={a.y} r={2} />
              </g>
            );
          })}
          {plotted.map(({ p, at }, i) => (
            <g data-ctl="CTL-P013-245"
              key={p.id}
              className={'hp' + (p.early ? ' early' : '')}
              data-year={coinYear(p.classYear) ?? undefined}
              role="button"
              tabIndex={0}
              // SWP-01 (W scan, 16 Nov): the dot draws initials, so its name starts with them (WCAG 2.5.3, Voice Control).
              aria-label={`${initials(p.name)}, ${p.name}: striking ${formatSigned(at.x)}, scoring ${formatSigned(at.y)}`}
              onClick={() => onPlayer(p.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onPlayer(p.id);
                }
              }}
            >
              <circle className="hit" cx={drawn[i]!.x} cy={drawn[i]!.y} r={HIT} fill="transparent" />
              <circle className="dotc" cx={drawn[i]!.x} cy={drawn[i]!.y} r={COIN} />
              <ChartText size={12} weight={600} x={drawn[i]!.x} y={drawn[i]!.y}>
                {initials(p.name)}
              </ChartText>
            </g>
          ))}
        </svg>
      </div>
      <div className="legend">
        {trails.length > 0 && <span>Line: from their first 10 rounds this season to their last 10</span>}
        <span>Dashed: team average</span>
        <span>Hollow: fewer than 5 rounds</span>
      </div>
      <ChartValues
        title="Player values vs Tour"
        headings={['Player', 'Striking', 'Scoring']}
        rows={[
          ...(as == null && ac == null ? [] : [['Team average', as == null ? null : formatSigned(as), ac == null ? null : formatSigned(ac)]]),
          ...plotted.map(({ p, at }) => [p.early ? `${p.name} · fewer than 5 rounds` : p.name, formatSigned(at.x), formatSigned(at.y)]),
          ...trails.map(({ p, from }) => [`${p.name} · first 10`, formatSigned(from.x), formatSigned(from.y)]),
        ]}
      />
      {missing.length > 0 && (
        <p className="nordss" data-ch-team-notplotted="">
          Not plotted: {missing.map((p) => `${p.first}, no ${STATION_SHORT[firstMissing(p) ?? 'putting'].toLowerCase()} figure yet`).join('; ')}
        </p>
      )}
    </section>
  );
}
