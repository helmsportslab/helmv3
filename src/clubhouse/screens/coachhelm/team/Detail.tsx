'use client';

import Link from 'next/link';
import { Activity, Check, TrendingDown, TrendingUp } from 'lucide-react';
import { createContext, useContext, useEffect, useState, type CSSProperties } from 'react';
import { STATIONS, type ChStation, type ChTeamBoardData, type ChTeamPart, type ChTeamPlayer } from '../../../data/coachhelm-team-shape';
import type { ChBriefGoalPlayer, ChCoachBrief } from '../../../data/coachhelm-coach-brief-shape';
import type { ChDiveTheme } from '../../../data/coachhelm-dive-shape';
import { COACH_MONDAY_BRIEF_HREF } from '../../../data/coachhelm-views-shape';
import { formatSigned } from '../../../lib/format';
import { chipNames } from '../../../lib/names';
import { plural } from '../../../lib/plural';
import { Icon } from '../../../ui/Icon';
import { BrassSeat, StatFigure } from '../../../ui/Brass';
import { STATION_GLYPH, STATION_NAME, STATION_SHORT } from './hole-geometry';
import { anyGauge, Chevron, readRulers, ReadRow, readTitle } from './parts';
import { barScale, spotScales, zeroAt } from './spot-scale';

/** What the board's cards say beyond their chart: the parts that draw figures the board already loads (More detail, 1 Jan 2027). */

type Themes = Record<string, Record<string, ChDiveTheme>>;

/** Each player's themes by category once they land; `pending` holds their place, a failed read draws nothing. */
export const ThemesContext = createContext<{ byPlayer: Themes | null; pending: boolean }>({ byPlayer: null, pending: false });

/** A part of the board as a value: now when it is one, later when it is a promise. */
export function useLanded<T>(part: Promise<ChTeamPart<T>> | ChTeamPart<T> | undefined): { value: T | null; pending: boolean } {
  const now = part && !(part instanceof Promise) ? part : null;
  const [landed, setLanded] = useState<{ value: T | null; pending: boolean }>({ value: now?.status === 'ok' ? now.value : null, pending: part != null && !now });
  useEffect(() => {
    let live = true;
    void Promise.resolve(part).then((p) => {
      if (live) setLanded({ value: p?.status === 'ok' ? p.value : null, pending: false });
    });
    return () => {
      live = false;
    };
  }, [part]);
  return landed;
}

/** Players with a figure at a part of the game, furthest behind Tour first. */
export function measuredAt(players: readonly ChTeamPlayer[], station: ChStation): Array<{ player: ChTeamPlayer; strokes: number }> {
  return players
    .flatMap((player) => {
      const strokes = player.legs[station].strokes;
      return strokes == null ? [] : [{ player, strokes }];
    })
    .sort((a, b) => a.strokes - b.strokes);
}

/** What a line calls each player: the first name, and more of the name where two players share it. */
const calledBy = (people: ReadonlyArray<{ id: string; name: string }>): Map<string, string> => {
  const said = chipNames(people.map((p) => p.name));
  return new Map(people.map((p, i) => [p.id, said[i]!]));
};

/** Behind Tour as the figures print: a loss that rounds to 0.0 is level. */
const isBehind = (strokes: number) => Math.round(strokes * 10) < 0;

/** The hole's answer in one line: the part that costs the most, how many are behind Tour there, and the player to start with. */
export function LeakLine({ station, team, players, onPlayer }: { station: ChStation; team: number; players: readonly ChTeamPlayer[]; onPlayer: (id: string) => void }) {
  const at = measuredAt(players, station);
  const called = calledBy(players);
  const first = at.find((x) => !x.player.early && isBehind(x.strokes)) ?? at.find((x) => isBehind(x.strokes));
  return (
    <div className="leak" data-ch-team-leak={station}>
      <BrassSeat icon={STATION_GLYPH[station]} tone="green" />
      <p>
        <b>{STATION_NAME[station]} costs the most</b>
        <span className="ch-num">
          {formatSigned(team)} a round
          {at.length > 0 && ` · ${at.filter((x) => isBehind(x.strokes)).length} of ${plural(at.length, 'player')} behind Tour`}
        </span>
      </p>
      {first && (
        <button data-ctl="CTL-P013-440" type="button" className="leak__go tapp" onClick={() => onPlayer(first.player.id)}>
          Start with {called.get(first.player.id)} <b className="ch-num">{formatSigned(first.strokes)}</b>
          <Chevron />
        </button>
      )}
    </div>
  );
}

/** A spot's three figures: how many are behind Tour, and the two ends of the group. One player has no ends to compare. */
export function SpotFigures({ players, station }: { players: readonly ChTeamPlayer[]; station: ChStation }) {
  const at = measuredAt(players, station);
  const called = calledBy(players);
  const last = at[0];
  const best = at[at.length - 1];
  if (!last || !best || at.length < 2) return null;
  return (
    <div className="spf" role="group" aria-label={`${STATION_NAME[station]} against Tour`}>
      <StatFigure label="Behind Tour" value={`${at.filter((x) => isBehind(x.strokes)).length} of ${at.length}`} context="players" />
      <StatFigure label="Weakest" value={formatSigned(last.strokes)} context={called.get(last.player.id)} />
      <StatFigure label="Strongest" value={formatSigned(best.strokes)} context={called.get(best.player.id)} />
    </div>
  );
}

/** The roster's own figures, as a spot has its three: the whole game against Tour, and the part most players lose most in. */
export function RosterFigures({ players }: { players: readonly ChTeamPlayer[] }) {
  const ranked = players.flatMap((p) => (p.total == null ? [] : [{ id: p.id, total: p.total }])).sort((a, b) => a.total - b.total);
  const last = ranked[0];
  const best = ranked[ranked.length - 1];
  if (!last || !best || ranked.length < 2) return null;
  const called = calledBy(players);
  const losing = players.filter((p) => p.rounds > 0 && p.worst);
  const often = STATIONS.map((station) => ({ station, n: losing.filter((p) => p.worst === station).length })).sort((a, b) => b.n - a.n);
  // Two parts level have no "most".
  const most = often[0]!.n > 1 && often[0]!.n > often[1]!.n ? often[0]! : null;
  return (
    <div className="spf" role="group" aria-label="The roster against Tour">
      <StatFigure label="Behind Tour" value={`${ranked.filter((x) => isBehind(x.total)).length} of ${ranked.length}`} context="players" />
      <StatFigure label="Weakest" value={formatSigned(last.total)} context={called.get(last.id)} />
      <StatFigure label="Strongest" value={formatSigned(best.total)} context={called.get(best.id)} />
      {most && <StatFigure label="Most often weakest" value={STATION_SHORT[most.station]} context={`for ${most.n} of ${plural(losing.length, 'player')}`} />}
    </div>
  );
}

/** "Strokes gained averaged …": the trend's own sentence without the part's name in front, which the card's title already says. */
const trendLine = (t: ChDiveTheme) => {
  const text = t.trend?.text ?? '';
  const cut = text.startsWith(`${t.label}: `) ? text.slice(t.label.length + 2) : text;
  return cut.charAt(0).toUpperCase() + cut.slice(1);
};

/** Who is improving or slipping at this spot, in the engine's own test for a real change. */
export function SpotMoving({ players, station, onPlayer }: { players: readonly ChTeamPlayer[]; station: ChStation; onPlayer: (id: string) => void }) {
  const { byPlayer, pending } = useContext(ThemesContext);
  if (!byPlayer && !pending) return null;
  const compared = players.flatMap((player) => {
    const theme = byPlayer?.[player.id]?.[station];
    return theme?.trend ? [{ player, theme, word: theme.trend.word }] : [];
  });
  const called = calledBy(players);
  // A player whose trends didn't come back isn't one who hasn't moved.
  const unread = byPlayer ? players.filter((p) => p.legs[station].strokes != null && !byPlayer[p.id]).length : 0;
  const unreadLine = unread > 0 ? unread === 1 ? '1 player’s trend didn’t load.' : `${unread} players’ trends didn’t load.` : null;
  const moving = compared.filter((x) => x.word !== 'No clear change').sort((a, b) => (a.word === b.word ? 0 : a.word === 'Slipping' ? -1 : 1));
  return (
    <div className="mov" data-ch-team-moving="" aria-busy={pending || undefined}>
      <h3 className="subh is-seated">
        <BrassSeat icon={Activity} size="sm" />
        Which way it’s moving
      </h3>
      {pending ? (
        <div className="sklc" aria-hidden="true">
          <span className="skl mov__w1" />
          <span className="skl mov__w2" />
        </div>
      ) : moving.length ? (
        <div className="rds">
          {moving.map(({ player, theme, word }) => (
            <button data-ctl="CTL-P013-441" type="button" className="rd tapp" key={player.id} onClick={() => onPlayer(player.id)}>
              <span className={'mv' + (word === 'Improving' ? ' is-improving' : '')}>
                <Icon icon={word === 'Improving' ? TrendingUp : TrendingDown} size={16} />
              </span>
              <span>
                <b>
                  {called.get(player.id)} is {word.toLowerCase()}
                </b>
                <span className="ev ch-num">{trendLine(theme)}</span>
              </span>
              <Chevron />
            </button>
          ))}
          {unreadLine && <p className="nordss">{unreadLine}</p>}
        </div>
      ) : (
        <p className="nordss">{unreadLine ?? (compared.length ? 'Nobody has clearly moved here. A change shows once it is bigger than a player’s usual swing from round to round.' : 'This shows once players have enough rounds to compare.')}</p>
      )}
    </div>
  );
}

const CLEARED_SHOWN = 3;

/** What cleared this week, by player, and the way into the whole brief. */
export function WeekFoot({ brief }: { brief: ChCoachBrief }) {
  const more = brief.cleared.length - CLEARED_SHOWN;
  return (
    <div className="wkf">
      {brief.cleared.length > 0 && (
        <>
          <h3 className="subh">Cleared · {brief.week}</h3>
          <ul>
            {brief.cleared.slice(0, CLEARED_SHOWN).map((line, i) => {
              const cut = line.indexOf(' · ');
              return (
                <li key={`${i}:${line}`}>
                  <BrassSeat icon={Check} />
                  <span>
                    <b>{cut < 0 ? line : line.slice(cut + 3)}</b>
                    {cut >= 0 && <span>{line.slice(0, cut)}</span>}
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      )}
      <Link data-ctl="CTL-P013-442" className="lk" prefetch={false} href={COACH_MONDAY_BRIEF_HREF}>
        {more > 0 ? `${more} more in the Monday brief` : 'Open the Monday brief'} <Chevron />
      </Link>
    </div>
  );
}

const GOAL_PLAYERS_SHOWN = 3;

/** The players' active goals under what they are working on: now and target, and where Tour stands on the same measure. */
export function GoalsPart({ goals, none, onPlayer }: { goals: readonly ChBriefGoalPlayer[]; none: string | null; onPlayer: (id: string) => void }) {
  const [all, setAll] = useState(false);
  if (!goals.length) return null;
  const called = calledBy(goals);
  const shown = all ? goals : goals.slice(0, GOAL_PLAYERS_SHOWN);
  return (
    <div className="gls" data-ch-team-goals="">
      <h3 className="subh">Goals</h3>
      {shown.flatMap((p) =>
        p.goals.map((g) => (
          <button data-ctl="CTL-P013-443" type="button" className="gl tapp" key={g.id} onClick={() => onPlayer(p.id)}>
            <span>
              <b>
                {called.get(p.id)} · {g.title}
              </b>
              {g.line && <span className="ch-num">{g.line}</span>}
              {g.standing && <span className="ch-num">{g.standing}</span>}
            </span>
            <Chevron />
          </button>
        )),
      )}
      {goals.length > GOAL_PLAYERS_SHOWN && (
        <button data-ctl="CTL-P013-444" type="button" className="more" aria-expanded={all} onClick={() => setAll((v) => !v)}>
          {all ? 'Show fewer' : `Show all ${goals.length} players’ goals`}
        </button>
      )}
      {none && <p className="nordss">{none}</p>}
    </div>
  );
}

/** Past this many checks a mark each is a texture, not a count, so the figure stands alone. */
const MARKS_MAX = 60;

/** One mark for each read checked against later rounds: filled when it was not wrong, hollow when it was. The figure beside it says both. */
export function CheckMarks({ right, of }: { right: number; of: number }) {
  if (of > MARKS_MAX) return null;
  return (
    <div className="marks" aria-hidden="true">
      {Array.from({ length: of }, (_, i) => (
        <i key={i} className={i < right ? undefined : 'is-wrong'} />
      ))}
    </div>
  );
}

const GLANCE_READS = 2;

/** The desktop panel's answer to "what about this player?": their four parts beside the team's, the reads to open, and what they are working on. */
export function PlayerGlance({ player, stations, brief, onRead }: { player: ChTeamPlayer; stations: ChTeamBoardData['stations']; brief: ChCoachBrief | null; onRead: (id: string) => void }) {
  const figures = STATIONS.flatMap((s) => [player.legs[s].strokes, stations[s].team]).filter((v): v is number => v != null);
  const scales = spotScales(figures);
  const zero = zeroAt(scales);
  const measured = STATIONS.some((s) => player.legs[s].strokes != null);
  const at = (v: number) => (v < 0 ? zero - barScale(v, scales.loss, scales.gain) * zero : zero + barScale(v, scales.loss, scales.gain) * (100 - zero));
  const reads = player.reads.needs.slice(0, GLANCE_READS);
  const lines = reads.map((read) => ({ player, read }));
  const rulers = readRulers(lines);
  const working = (brief?.working ?? []).filter((w) => w.playerId === player.id);
  const goals = brief?.goals.find((g) => g.id === player.id)?.goals ?? [];
  return (
    <>
      {measured && (
        <section className="card glc" data-ch-team-glance="parts">
          <div className="ch">
            <h4>Against Tour</h4>
            <span className="meta">Strokes a round</span>
          </div>
          <div className="bars" style={{ '--ch-spot-zero': zero / 100 } as CSSProperties}>
            {STATIONS.map((s) => {
              const v = player.legs[s].strokes;
              const team = stations[s].team;
              return (
                <div className="br" key={s}>
                  <span className="bn">{STATION_SHORT[s]}</span>
                  {v == null ? (
                    <span className="bmiss">{player.legs[s].missing ?? 'Not measured'}</span>
                  ) : (
                    <span className="bt" aria-hidden="true">
                      <i className="z" />
                      {team != null && <i className="avg" style={{ left: `${at(team)}%` }} />}
                      <i className={`bf ${v < 0 ? 'l' : 'g'}${player.early ? ' early' : ''}`} style={{ transform: `scaleX(${barScale(v, scales.loss, scales.gain)})` }} />
                    </span>
                  )}
                  <span className={'bv ch-num' + (v == null ? ' is-none' : Math.abs(v) < 0.05 ? ' is-even' : v > 0 ? ' g' : '')}>{v == null ? '—' : formatSigned(v)}</span>
                </div>
              );
            })}
          </div>
          <div className="legend">
            <span>
              <i className="tourkey" aria-hidden="true" />
              Tour
            </span>
            <span>Dashed: team average</span>
          </div>
        </section>
      )}
      {reads.length > 0 && (
        <section className="card" data-ch-team-glance="reads">
          <div className="ch">
            <h4>Open reads</h4>
            <span className="meta">{player.reads.needs.length > reads.length ? `First ${reads.length} of ${player.reads.needs.length}` : player.reads.needs.length}</span>
          </div>
          <div className="rds">
            {reads.map((r) => (
              <ReadRow key={r.id} player={player} read={r} onOpen={onRead} drill rulers={rulers} />
            ))}
          </div>
          {anyGauge(lines) && <p className="rgk">On each line, better is to the right.</p>}
        </section>
      )}
      {(working.length > 0 || goals.length > 0) && (
        <section className="card" data-ch-team-glance="work">
          <div className="ch">
            <h4>Working on</h4>
          </div>
          {working.map((w) => (
            <div className="wk" key={w.id}>
              <div>
                <b className="ch-num">{readTitle(player, w.title)}</b>
                {w.line && <span>{w.line}</span>}
                <span className="st">{[w.word, w.since].filter(Boolean).join(' · ')}</span>
              </div>
            </div>
          ))}
          {goals.map((g) => (
            <div className="wk" key={g.id}>
              <div>
                <b className="ch-num">Goal · {g.title}</b>
                {g.line && <span>{g.line}</span>}
                {g.standing && <span>{g.standing}</span>}
              </div>
            </div>
          ))}
        </section>
      )}
      {!measured && !reads.length && !working.length && !goals.length && <p className="lede">Against Tour. {STATIONS.map((s) => player.legs[s].missing).find(Boolean) ?? 'Shows once there are enough rounds with shots.'}</p>}
    </>
  );
}
