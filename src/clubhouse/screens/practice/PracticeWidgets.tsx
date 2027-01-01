'use client';

import { ArrowDown, ArrowUp, CalendarClock, ChevronRight, ClipboardCheck, Target } from 'lucide-react';
import Link from 'next/link';
import { dayWords, hoursWords, insightWindow, type ChInsightsData, type ChSgRead } from '../../data/practice-insights-shape';
import { gameMix, hoursBars, hoursScale, type ChDrillAverage, type ChGameMix, type ChHoursBar, type ChLastPractice, type GamePart } from '../../data/practice-widgets-shape';
import { changeTone, formatFixed, formatSigned, printedDelta } from '../../lib/format';
import { listInWords } from '../../lib/hub-tab-logic';
import { plural } from '../../lib/plural';
import { Badge } from '../../ui/Badge';
import { Meter, StatFigure } from '../../ui/Brass';
import { Button } from '../../ui/Button';
import { ChartTable } from '../../ui/charts/ChartTable';
import { Icon } from '../../ui/Icon';
import { RefreshNotice } from '../../ui/RefreshNotice';
import { Skeleton, SkelLine } from '../../ui/States';
import { Tile, TileLoading } from '../../ui/Tile';
import { AreaSeat, type SeatPart } from './AreaSeat';

/**
 * Practice's widgets for a coach (1 Jan 2027): where the practice time goes beside the strokes the team loses, the hours planned
 * week by week, and how the last practice went. Each has a figure, what it is measured against, and the page it opens. Every
 * value is written on its mark, so nothing waits behind a hover.
 */
const INSIGHTS = '/golf/dashboard/practice/insights';
const HOURS = `${INSIGHTS}?view=hours&weeks=6`;

export const PART_WORDS: Record<GamePart, string> = { tee: 'Off the tee', approach: 'Approach', around: 'Around the green', putting: 'Putting' };
export const PART_SEAT: Record<GamePart, SeatPart> = { tee: 'tee', approach: 'approach', around: 'short_game', putting: 'putting' };
const REST_WORDS: Record<ChGameMix['rest'][number]['key'], string> = { course: 'on the course', body: 'fitness and mental', own: 'own work', unassigned: 'with no drill set' };

/** "Off the tee and approach": parts in a sentence, the first with its capital. */
export const partsInWords = (parts: readonly GamePart[]): string => listInWords(parts.map((p, i) => (i ? PART_WORDS[p].toLowerCase() : PART_WORDS[p])));

/** What strokes gained says when it has no figure: never a zero. */
export function sgUnread(read: ChSgRead | undefined): string | null {
  if (!read || read.status === 'failed') return 'Strokes gained didn’t load, so this is practice time alone.';
  if (read.status === 'none') return 'No round in the last 12 weeks has strokes gained to set beside it.';
  if (read.status === 'thin') return 'Strokes gained needs three rounds from a player before it shows here.';
  return null;
}

/** The one sentence the numbers make: what costs the most, and what it gets. */
export function gameLine(mix: ChGameMix): string {
  const c = mix.costly;
  // Minutes with no drill named could have been any part's, so only a window without them says "no practice time".
  const unset = mix.rest.some((r) => r.key === 'unassigned');
  if (c) return c.minutes === 0 ? `${PART_WORDS[c.part]} loses the most strokes and has had no ${unset ? 'drill set for it' : 'practice time'}.` : `${PART_WORDS[c.part]} loses the most strokes and gets ${c.pct}% of practice.`;
  const top = Math.max(...mix.rows.map((r) => r.minutes));
  const most = mix.rows.filter((r) => r.minutes === top);
  if (top > 0 && most.length === mix.rows.length) return `The four parts of the game get ${hoursWords(top)} each.`;
  return top > 0 ? `${partsInWords(most.map((r) => r.part))} ${most.length > 1 ? 'get' : 'gets'} the most of the four parts, ${hoursWords(top)}${most.length > 1 ? ' each' : ` of ${hoursWords(mix.total)}`}.` : 'No drill has set a part of the game yet.';
}

/** This week's hours, against the limit as the brass mark on their bar. */
export function WeekFigure({ bars }: { bars: readonly ChHoursBar[] }) {
  const now = bars[bars.length - 1]!;
  const all = now.done + now.planned;
  const over = now.cap != null && all > now.cap ? hoursWords(all - now.cap) : null;
  return (
    <StatFigure label="This week" value={hoursWords(all)} unit={now.cap != null ? `of ${hoursWords(now.cap)} allowed` : undefined} delta={over && <Badge tone="warning">{over} over</Badge>} context={weekAgainst(bars)}>
      {now.cap != null && <Meter value={all} benchmark={now.cap} max={Math.max(now.cap, all)} label={`${hoursWords(all)} planned this week, of a limit of ${hoursWords(now.cap)}`} />}
    </StatFigure>
  );
}

/** Two bars a row on shared rows: practice time from the left, strokes gained either side of its zero. */
export function GameBars({ mix }: { mix: ChGameMix }) {
  const most = Math.max(1, ...mix.rows.map((r) => r.minutes));
  const sgs = mix.rows.flatMap((r) => (r.sg == null ? [] : [r.sg]));
  const has = sgs.length > 0;
  const lo = Math.min(0, ...sgs);
  const hi = Math.max(0, ...sgs);
  const width = hi - lo || 1;
  const zero = (-lo / width) * 100;
  return (
    <>
      <div className={'ch-prw-game' + (has ? '' : ' is-time')} aria-hidden="true">
        <div className="ch-prw-game__h">
          <span />
          <span>Practice time</span>
          {has && <span>Strokes gained</span>}
        </div>
        {mix.rows.map((r) => (
          <div key={r.part} className="ch-prw-game__r" data-costly={mix.costly?.part === r.part || undefined}>
            <span className="ch-prw-game__n">
              <AreaSeat part={PART_SEAT[r.part]} lead={mix.costly?.part === r.part} />
              <b>{PART_WORDS[r.part]}</b>
            </span>
            <span className="ch-prw-game__t">
              <span className="ch-prw-game__track">
                <i style={{ ['--ch-prw-to' as string]: `${100 - (r.minutes / most) * 100}%` }} />
              </span>
              <span className="ch-num">
                {hoursWords(r.minutes)} <small>{r.pct}%</small>
              </span>
            </span>
            {has && (
              <span className="ch-prw-game__s">
                <span className="ch-prw-game__axis" style={{ ['--ch-prw-zero' as string]: `${zero}%` }}>
                  {r.sg != null && changeTone(r.sg, false) && <i className={changeTone(r.sg, false)} style={{ ['--ch-prw-from' as string]: `${r.sg < 0 ? zero - (-r.sg / width) * 100 : zero}%`, ['--ch-prw-to' as string]: `${100 - (r.sg < 0 ? zero : zero + (r.sg / width) * 100)}%` }} />}
                </span>
                <span className={'ch-num' + (r.sg == null ? ' is-none' : ' ' + changeTone(r.sg, false))}>{r.sg == null ? 'No figure' : formatSigned(r.sg)}</span>
              </span>
            )}
          </div>
        ))}
      </div>
      <ChartTable
        caption="Practice time and strokes gained by part of the game"
        columns={has ? ['Part of the game', 'Practice time', 'Share', 'Strokes gained a round'] : ['Part of the game', 'Practice time', 'Share']}
        rows={mix.rows.map((r) => [PART_WORDS[r.part], hoursWords(r.minutes), `${r.pct}%`, ...(has ? [r.sg == null ? 'No figure' : formatSigned(r.sg)] : [])])}
      />
    </>
  );
}

/** What isn't one of the four parts, said in a line: it is in the percentages above. */
export const restLine = (mix: ChGameMix): string | null => (mix.rest.length ? `The rest: ${mix.rest.map((r) => `${hoursWords(r.minutes)} ${REST_WORDS[r.key]}`).join(', ')}.` : null);

const TIME_TITLE = 'Where the time goes';
export function TimeWidget({ data }: { data: ChInsightsData }) {
  const w = insightWindow(data.today, 6);
  const sg = data.recent?.team;
  const mix = gameMix(data.practices, w.from, w.to, sg);
  const unread = sgUnread(sg);
  return (
    <Tile
      title={TIME_TITLE}
      icon={Target}
      rank="rim"
      className="ch-prw-time"
      action={
        <Button data-ctl="CTL-P017-282" variant="ghost" size="sm" href={`${INSIGHTS}?weeks=6`} rightIcon={ChevronRight}>
          Insights
        </Button>
      }
    >
      {mix.practices === 0 ? (
        <p className="ch-prw-none">Once a published practice has run, its minutes show here by part of the game, beside the strokes your team gains and loses.</p>
      ) : (
        <>
          <p className="ch-prw-lead">{gameLine(mix)}</p>
          <GameBars mix={mix} />
          <p className="ch-prw-foot ch-num">
            {restLine(mix)} {plural(mix.practices, 'practice')} in 6 weeks. {unread ?? 'Strokes gained a round, over the last 12 weeks of tournaments and qualifying.'}
          </p>
        </>
      )}
    </Tile>
  );
}

/**
 * What one plan trains: its own minutes by part of the game, beside the strokes the team gains and loses there. On the plan page it
 * is the published plan; in the builder it is the plan as it is being written, without strokes gained (the builder doesn't read it).
 */
export function PlanParts({ mix, sg, insights = false }: { mix: ChGameMix; sg?: ChSgRead; /** The way to Insights, on the plan page. */ insights?: boolean }) {
  const c = mix.costly;
  const unread = sg ? sgUnread(sg) : null;
  const trained = mix.rows.some((r) => r.minutes > 0);
  const line = c ? (c.minutes ? `${PART_WORDS[c.part]} loses the most strokes. This plan gives it ${hoursWords(c.minutes)}.` : `${PART_WORDS[c.part]} loses the most strokes and isn’t in this plan.`) : sg ? null : gameLine(mix);
  return (
    <Tile
      title="What it trains"
      icon={Target}
      className="ch-prw-plan"
      action={
        insights ? (
          <Button data-ctl="CTL-P017-289" variant="ghost" size="sm" href={`${INSIGHTS}?weeks=6`} rightIcon={ChevronRight}>
            Insights
          </Button>
        ) : undefined
      }
    >
      {mix.total === 0 || (!trained && !mix.rest.some((r) => r.key === 'course' || r.key === 'body')) ? (
        <p className="ch-prw-none">Put a drill in a block and its minutes show here by part of the game.</p>
      ) : (
        <>
          {line && <p className="ch-prw-lead">{line}</p>}
          <GameBars mix={mix} />
          {(mix.rest.length > 0 || sg) && (
            <p className="ch-prw-foot ch-num">
              {restLine(mix)} {unread ?? (sg && 'Strokes gained a round, over the last 12 weeks.')}
            </p>
          )}
        </>
      )}
    </Tile>
  );
}

const weekWord = (b: Pick<ChHoursBar, 'monday'>) => dayWords(b.monday, { month: 'short', day: 'numeric' });

/** A bar a week from zero, its hours written on it, the week's limit drawn when it is near enough to the bars to be to scale. */
export function HoursChart({ bars, limits = true }: { bars: readonly ChHoursBar[]; /** Off on a player's own time, which has no limit to read against. */ limits?: boolean }) {
  const { top, ticks, limit } = hoursScale(bars);
  const at = (m: number) => `${(m / top) * 100}%`;
  return (
    <>
      <div className="ch-prw-hours" aria-hidden="true" data-planned={bars.some((b) => b.planned > 0) || undefined}>
        <div className="ch-prw-hours__plot">
          {ticks.map((t) => (
            <span key={t} className="ch-prw-hours__tick" style={{ bottom: at(t) }}>
              <small className="ch-num">{t / 60} h</small>
            </span>
          ))}
          {limit != null && (
            <span className="ch-prw-hours__limit" style={{ bottom: at(limit) }}>
              <small className="ch-num">Limit {hoursWords(limit)}</small>
            </span>
          )}
          <div className="ch-prw-hours__bars">
            {bars.map((b) => {
              const all = b.done + b.planned;
              const over = b.cap != null && all > b.cap;
              return (
                <span key={b.monday} className={'ch-prw-hours__b' + (b.current ? ' is-now' : '') + (over ? ' is-over' : '')}>
                  <small className="ch-num">{all ? hoursWords(all) : 'None'}</small>
                  {b.planned > 0 && <i className="is-planned" style={{ height: at(b.planned) }} />}
                  {b.done > 0 && <i style={{ height: at(b.done) }} />}
                </span>
              );
            })}
          </div>
        </div>
        <div className="ch-prw-hours__x">
          {bars.map((b) => (
            <small key={b.monday} className={'ch-num' + (b.current ? ' is-now' : '')}>
              {weekWord(b)}
            </small>
          ))}
        </div>
      </div>
      <ChartTable
        caption="Planned practice hours by week"
        columns={['Week of', 'Done', 'Still planned', ...(limits ? ['Weekly limit'] : [])]}
        rows={bars.map((b) => [dayWords(b.monday), hoursWords(b.done), hoursWords(b.planned), ...(limits ? [b.cap != null ? hoursWords(b.cap) : 'None'] : [])])}
      />
    </>
  );
}

/** This week beside last week, in words; a week still running is never called "less". */
export function weekAgainst(bars: readonly ChHoursBar[]): string | null {
  const now = bars[bars.length - 1];
  const before = bars[bars.length - 2];
  if (!now || !before) return null;
  const all = now.done + now.planned;
  const was = before.done + before.planned;
  const left = now.planned ? `${hoursWords(now.planned)} still to come. ` : '';
  if (all === was) return `${left}The same as last week.`;
  return `${left}${all > was ? `${hoursWords(all - was)} more than last week.` : `Last week was ${hoursWords(was)}.`}`;
}

const HOURS_TITLE = 'Planned hours';
export function HoursWidget({ data }: { data: ChInsightsData }) {
  const bars = hoursBars(data.practices, data.limits, data.today);
  const any = bars.some((b) => b.done + b.planned > 0);
  return (
    <Tile
      title={HOURS_TITLE}
      icon={CalendarClock}
      className="ch-prw-hrs"
      action={
        <Button data-ctl="CTL-P017-283" variant="ghost" size="sm" href={HOURS} rightIcon={ChevronRight}>
          Week by week
        </Button>
      }
    >
      {any ? (
        <>
          <WeekFigure bars={bars} />
          <HoursChart bars={bars} />
          {data.limits.failed ? <p className="ch-prw-foot">Your saved limits didn’t load, so this reads Calendar’s defaults.</p> : data.limits.from === 'default' && <p className="ch-prw-foot">No division is set, so the limit is the NCAA Division I one.</p>}
        </>
      ) : (
        <p className="ch-prw-none">A bar a week builds here as plans are published, read against your weekly limit.</p>
      )}
    </Tile>
  );
}

const average = (d: Pick<ChDrillAverage, 'format' | 'attempts'>, v: number) => (d.format === 'makes' ? `${formatFixed(v, 1)} of ${d.attempts}` : `${formatFixed(v, 1)} pts`);

/** Against the time before: an arrow for the way it went, and both figures in words. More is better in both ways of scoring. */
function Against({ d }: { d: ChDrillAverage }) {
  if (!d.before) return <span className="ch-prw-sc__b">No earlier score in 6 weeks</span>;
  const diff = printedDelta(d.average - d.before.average, 1);
  return (
    <span className="ch-prw-sc__b ch-num">
      {diff !== 0 && <Icon icon={diff > 0 ? ArrowUp : ArrowDown} size={14} />}
      <span>
        {diff === 0 ? 'Level with' : diff > 0 ? 'Up from' : 'Down from'} {formatFixed(d.before.average, 1)} on {dayWords(d.before.day, { month: 'short', day: 'numeric' })}
      </span>
    </span>
  );
}

const LAST_TITLE = 'Last practice';
export function LastWidget({ last }: { last: ChLastPractice | null }) {
  if (!last) return null;
  const scores = last.scores === 'failed' ? [] : last.scores.slice(0, 4);
  return (
    <Tile title={LAST_TITLE} icon={ClipboardCheck} className="ch-prw-last" meta={dayWords(last.day)}>
      <Link data-ctl="CTL-P017-284" className="ch-prw-last__go" href={`/golf/dashboard/practice/plan/${last.planId}`} data-ch-press=".97">
        <span>
          <b>{last.title}</b>
          <span className="ch-num">
            {hoursWords(last.minutes)} with {plural(last.players, 'player')}
          </span>
        </span>
        <Icon icon={ChevronRight} size={16} />
      </Link>
      {last.ownWork && (
        <div className="ch-prw-own">
          <span>Own work</span>
          <Meter value={last.ownWork.done} max={last.ownWork.of} label={`${last.ownWork.done} of ${last.ownWork.of} players have done their own work`} />
          <span className="ch-num" aria-hidden="true">
            {last.ownWork.done} of {last.ownWork.of} done
          </span>
        </div>
      )}
      {last.scores === 'failed' ? (
        <RefreshNotice code="CH-17122" title="The drill scores didn’t load" body="The rest of this practice is up to date. Try again." />
      ) : scores.length ? (
        <ul className="ch-prw-sc" aria-label="Team averages in the scored drills">
          {scores.map((d) => (
            <li key={`${d.drillId}:${d.format}:${d.attempts}`}>
              <b>{d.name}</b>
              <span className="ch-prw-sc__v ch-num">{average(d, d.average)}</span>
              <span className="ch-prw-sc__p ch-num">Average of {plural(d.players, 'score')}</span>
              <Against d={d} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="ch-prw-foot">No drill was scored. Give a drill a score and the team’s average shows here, beside the time before.</p>
      )}
    </Tile>
  );
}

/** A widget whose read failed keeps its card and its name, with the one way to try again. */
export function WidgetUnread({ card }: { card: 'time' | 'hours' | 'last' }) {
  return (
    <Tile title={card === 'time' ? TIME_TITLE : card === 'hours' ? HOURS_TITLE : LAST_TITLE} icon={card === 'time' ? Target : card === 'hours' ? CalendarClock : ClipboardCheck}>
      <RefreshNotice code="CH-17122" title="This didn’t load" body="Your plans are up to date. Try again." />
    </Tile>
  );
}

/* In waiting: each card's own title over bars the height of the lines and the chart they stand for. */
export function TimeWidgetLoading() {
  return (
    <TileLoading title={TIME_TITLE} icon={Target} rank="rim" className="ch-prw-time">
      <SkelLine line={22} bar={14} width="78%" />
      <div className="ch-prw-sk-rows">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} width="100%" height={28} radius={8} />
        ))}
      </div>
      <SkelLine line={18} bar={11} width="90%" />
    </TileLoading>
  );
}
export function HoursWidgetLoading() {
  return (
    <TileLoading title={HOURS_TITLE} icon={CalendarClock} className="ch-prw-hrs">
      <SkelLine line={34} bar={22} width={150} />
      <SkelLine line={20} bar={12} width="64%" />
      <Skeleton shape="solid" width="100%" height={164} radius={12} />
    </TileLoading>
  );
}
