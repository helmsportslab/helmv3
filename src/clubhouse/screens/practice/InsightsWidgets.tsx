'use client';

import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { dayWords, hoursWords, insightWindow, type ChInsightsData, type ChInsightWeeks } from '../../data/practice-insights-shape';
import { GAME_PARTS, gameMix, hoursBars, practiceRows, type GamePart } from '../../data/practice-widgets-shape';
import { plural } from '../../lib/plural';
import { Icon } from '../../ui/Icon';
import { Tile } from '../../ui/Tile';
import { AreaSeat } from './AreaSeat';
import { Allowance, GameBars, gameLine, HoursChart, PART_SEAT, partsInWords, restLine, sgUnread, weekAgainst } from './PracticeWidgets';

/** Insights' lead (1 Jan 2027): the window's minutes beside the strokes the team gains and loses, said in a sentence first. */
export function GameLead({ data, weeks }: { data: ChInsightsData; weeks: ChInsightWeeks }) {
  const w = insightWindow(data.today, weeks);
  const sg = data.recent?.team;
  const mix = gameMix(data.practices, w.from, w.to, sg);
  return (
    <Tile title="Time against strokes" className="ch-prw-time" meta={plural(mix.practices, 'practice')}>
      <p className="ch-prw-lead">{gameLine(mix)}</p>
      <GameBars mix={mix} />
      <p className="ch-prw-foot ch-num">
        {restLine(mix)} {sgUnread(sg) ?? 'Strokes gained a round, over the last 12 weeks of tournaments and qualifying.'}
      </p>
    </Tile>
  );
}

/** Past this share of the busiest cell a cell is deep green with light figures. */
const DEEP = 0.55;
/** How green a cell is. The middle greens are skipped, because neither ink reads on them. */
const heatOf = (share: number) => Math.round(share > DEEP ? 94 + ((share - DEEP) / (1 - DEEP)) * 6 : share * 60);
const SHORT: Record<GamePart, string> = { tee: 'Tee', approach: 'Approach', around: 'Around', putting: 'Putting' };
/** A phone's column is too narrow for the whole word. */
const TINY: Record<GamePart, string> = { tee: 'Tee', approach: 'Appr.', around: 'Short', putting: 'Putt' };
/** How many practices the board lists before it says how many more there are. */
const BOARD_ROWS = 8;

/** Practice by practice: the minutes each one gave each part, darker for more, so a part that keeps being skipped is a pale column. */
export function PracticeBoard({ data, weeks }: { data: ChInsightsData; weeks: ChInsightWeeks }) {
  const w = insightWindow(data.today, weeks);
  const rows = practiceRows(data.practices, w.from, w.to);
  const shown = rows.slice(0, BOARD_ROWS);
  const most = Math.max(1, ...rows.flatMap((r) => GAME_PARTS.map((p) => r.parts[p])));
  const gaps = GAME_PARTS.map((p) => ({ p, n: rows.filter((r) => r.parts[p] === 0).length }));
  const n = Math.max(...gaps.map((g) => g.n));
  const without = gaps.filter((g) => g.n === n).map((g) => g.p);
  const said = without.length === GAME_PARTS.length ? 'Each part of the game' : partsInWords(without);
  // A block with no drill named may have been any part, so then it is the drill that was missing, not the work.
  const verb = rows.some((r) => r.unset) ? 'had no drill in' : without.length === 1 || without.length === GAME_PARTS.length ? 'was left out of' : 'were each left out of';
  return (
    <Tile title="Practice by practice" className="ch-prw-board" meta="Minutes">
      <p className="ch-prw-lead">{n === 0 ? 'Every practice had all four parts of the game.' : `${said} ${verb} ${n} of ${plural(rows.length, 'practice')}.`}</p>
      <table className="ch-prw-heat">
        <thead>
          <tr>
            <th scope="col">
              <span className="ch-sr-only">Practice</span>
            </th>
            {GAME_PARTS.map((p) => (
              <th key={p} scope="col">
                <AreaSeat part={PART_SEAT[p]} size="sm" />
                <span className="is-long">{SHORT[p]}</span>
                <span className="is-short" aria-hidden="true">
                  {TINY[p]}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {shown.map((r) => (
            <tr key={r.planId}>
              <th scope="row">
                <Link data-ctl="CTL-P017-287" href={`/golf/dashboard/practice/plan/${r.planId}`}>
                  <span>
                    <b className="ch-num">{dayWords(r.day, { month: 'short', day: 'numeric' })}</b>
                    <span>{r.title}</span>
                  </span>
                  <Icon icon={ChevronRight} size={14} />
                </Link>
              </th>
              {GAME_PARTS.map((p) => (
                <td key={p} className="ch-num" data-none={r.parts[p] === 0 || undefined} data-deep={r.parts[p] / most > DEEP || undefined} style={{ ['--heat' as string]: `${heatOf(r.parts[p] / most)}%` }}>
                  {r.parts[p]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length > shown.length && <p className="ch-prw-foot ch-num">{plural(rows.length - shown.length, 'earlier practice')} in these weeks.</p>}
    </Tile>
  );
}

/** Planned hours' lead: this week's figure and a bar a week, with the weekly limit where it is near enough to draw to scale. */
export function HoursLead({ data, weeks }: { data: ChInsightsData; weeks: ChInsightWeeks }) {
  const bars = hoursBars(data.practices, data.limits, data.today, weeks);
  const now = bars[bars.length - 1]!;
  const all = now.done + now.planned;
  const over = now.cap != null && all > now.cap;
  const full = bars.filter((b) => !b.current);
  const busiest = bars.reduce((a, b) => (b.done + b.planned > a.done + a.planned ? b : a));
  const usual = full.length ? Math.round(full.reduce((n, b) => n + b.done, 0) / full.length) : null;
  const facts = [
    ...(usual != null ? [{ k: `Average of the last ${plural(full.length, 'week')}`, v: hoursWords(usual) }] : []),
    { k: 'Busiest week', v: `${hoursWords(busiest.done + busiest.planned)}, ${busiest.current ? 'this week' : dayWords(busiest.monday, { month: 'short', day: 'numeric' })}` },
  ];
  return (
    <Tile title="Week by week" className="ch-prw-hlead">
      <div className="ch-prw-hlead__w">
        <p className="ch-prw-fig ch-num">
          <b className={over ? 'is-over' : undefined}>{hoursWords(all)}</b>
          <span>this week{now.cap != null ? `, of ${hoursWords(now.cap)} allowed` : ''}</span>
        </p>
        <Allowance bar={now} />
        <p className="ch-prw-sub ch-num">
          {over ? `${hoursWords(all - now.cap!)} over the limit. ` : ''}
          {weekAgainst(bars)}
        </p>
        <dl className="ch-prw-facts">
          {facts.map((f) => (
            <div key={f.k}>
              <dt>{f.k}</dt>
              <dd className="ch-num">{f.v}</dd>
            </div>
          ))}
        </dl>
      </div>
      <HoursChart bars={bars} />
    </Tile>
  );
}
