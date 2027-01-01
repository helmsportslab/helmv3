import { Avatar } from '../../ui/Avatar';
import { formatFixed, formatHcp } from '../../lib/format';
import { NoData } from '../../ui/NoData';
import type { ChRosterPlayer } from '../../data/roster';
import type { ChTeammate } from '../../data/roster-player';
import { classMix, classOther, classUnset, teamCardFigures, yearKeyOf, type RosterClock } from './format';
import type { handicapPlace } from './team';
import { nameList } from './useJoinRequests';
import { plural, pluralWord } from '../../lib/plural';

/** How far along the team's range, lowest to highest, a handicap sits. */
const share = (h: number, all: readonly number[]) => Math.round(((h - all[0]!) / (all[all.length - 1]! - all[0]! || 1)) * 1000) / 10;

/** Coach or player, the same card; a player's holds neither availability, waiting nor the top five, in the DOM or in the props. */
type Props =
  | { viewer: 'coach'; season: string | null; players: ChRosterPlayer[]; waiting: number | null; statsError: boolean; clock: RosterClock }
  | { viewer: 'player'; season: string | null; players: ReadonlyArray<{ gradYear: number | null }>; clock: RosterClock; /** The reader's classmates, who graduate with them. */ classmates?: ReadonlyArray<ChTeammate>; /** Their handicap among the team's. */ place?: ReturnType<typeof handicapPlace> };

/**
 * The Roster's one feature card (classes-roster-home 06 7.2): the season, the counts, the total, the class mix in year colours with its
 * legend and, for a coach, the top five's coins and mean. Fills `--ch-frame`; flat, no radial light.
 */
export function RosterTeamCard(props: Props) {
  const { season, clock } = props;
  // roster-11: the card is the active roster for both. A player's list holds only active teammates; a coach's holds inactive
  // players too, who are counted apart in the line below and are in neither the total nor the class split.
  const players = props.viewer === 'coach' ? props.players.filter((p) => p.status === 'active') : props.players;
  const inactive = props.viewer === 'coach' ? props.players.length - players.length : 0;
  const coach = props.viewer === 'coach' ? teamCardFigures(props.players, props.statsError) : null;
  const total = players.length;
  const waiting = props.viewer === 'coach' ? props.waiting : null;
  // REC-C45: a class with nobody in it isn't listed.
  const mix = classMix(players, clock).filter((m) => m.count > 0);
  // ROS-1: a coach's card leads with who can play this week, then who is out, injured and away apart ("9 can play · 1 injured
  // · 1 away"); it counted injured but never away, which sat inside "active". A player's card holds no availability (30805).
  // REC-C45: the count of players stands once, large; the line under the season never says the same number again.
  const counts = (
    coach
      ? [coach.canPlay === total && total > 1 ? 'Everyone can play' : `${coach.canPlay} can play`, coach.injured > 0 ? `${coach.injured} injured` : null, coach.away > 0 ? `${coach.away} away` : null, waiting ? `${waiting} waiting` : null, inactive > 0 ? `${inactive} inactive` : null]
      : []
  )
    .filter(Boolean)
    .join(' · ');
  const classmates = props.viewer === 'player' ? (props.classmates ?? []) : [];
  const place = props.viewer === 'player' ? props.place : null;
  const title = season ? `${season} season` : null;
  // W23: players with no class year are counted too ("1 not set"), so the split adds up to the roster. F-0022: a year outside this season's four is a year,
  // named as one ("2 Class of 2026"), on the neutral tone the coins keep for it.
  const other = classOther(players, clock);
  const unset = classUnset(players);
  const mixWords = [...mix.map((m) => `${m.count} ${m.label}`), ...other.map((y) => `${y.count} ${y.label}`), unset > 0 ? `${unset} not set` : null].filter(Boolean).join(', ');
  return (
    <section className="ch-rs-tcard" role="group" aria-label={[title ?? 'Season not set', plural(total, 'player'), counts].filter(Boolean).map((s) => `${s}.`).join(' ')}>
      <div className="ch-rs-tcard__top">
        <span className="ch-rs-tcard__h">
          <b>{title ?? <NoData />}</b>
          {counts && <span className="ch-num">{counts}</span>}
        </span>
        <span className="ch-rs-tcard__n">
          <b className="ch-num">{total}</b>
          <span>{pluralWord(total, 'player', 'players')}</span>
        </span>
      </div>
      {mixWords && (
        <>
          <span className="ch-rs-mix" role="img" aria-label={mixWords}>
            {mix.map((m) => (
              <i key={m.key} data-year={m.key} style={{ flexGrow: m.count }} />
            ))}
            {other.map((y) => (
              <i key={y.year} data-year="none" style={{ flexGrow: y.count }} />
            ))}
            {unset > 0 && <i data-year="none" style={{ flexGrow: unset }} />}
          </span>
          <span className="ch-rs-mix__lg" aria-hidden="true">
            {mix.map((m) => (
              <span key={m.key} data-year={m.key}>
                <i />
                <span>
                  <b className="ch-num">{m.count}</b> {m.label}
                </span>
              </span>
            ))}
            {other.map((y) => (
              <span key={y.year} data-year="none">
                <i />
                <span>
                  <b className="ch-num">{y.count}</b> {y.label}
                </span>
              </span>
            ))}
            {unset > 0 && (
              <span data-year="none">
                <i />
                <span>
                  <b className="ch-num">{unset}</b> not set
                </span>
              </span>
            )}
          </span>
        </>
      )}
      {coach?.topFive && (
        <div className="ch-rs-tcard__f" role="group" aria-label={`Top five average ${formatFixed(coach.topFiveMean)}`}>
          <span className="ch-rs-tcard__coins" aria-hidden="true">
            {coach.topFive.map((p) => (
              <Avatar key={p.id} name={p.name} id={p.id} size="sm" year={yearKeyOf(p.gradYear, clock)} />
            ))}
          </span>
          <span>Top five</span>
          <em className="ch-num">{formatFixed(coach.topFiveMean)} avg</em>
        </div>
      )}
      {place && (
        <div className="ch-rs-tcard__hcp">
          <span>
            <b>Your handicap {formatHcp(place.mine)}</b> <span className="ch-num">{`${place.tied ? 'Level at ' : ''}${place.rank} of ${place.all.length}, lowest first`}</span>
          </span>
          <span className="ch-rs-best__rail" aria-hidden="true">
            {place.all.map((h, i) => (
              <i key={i} style={{ left: `${share(h, place.all)}%` }} />
            ))}
            <i className="is-best" style={{ left: `${share(place.mine, place.all)}%` }} />
          </span>
          <span className="ch-rs-tcard__ends ch-num" aria-hidden="true">
            <span>{formatHcp(place.all[0]!)}</span>
            <span>{formatHcp(place.all[place.all.length - 1]!)}</span>
          </span>
        </div>
      )}
      {classmates.length > 0 && (
        <div className="ch-rs-tcard__f is-class">
          <span className="ch-rs-tcard__coins" aria-hidden="true">
            {classmates.slice(0, 5).map((p) => (
              <Avatar key={p.id} name={p.name} id={p.id} size="sm" year={yearKeyOf(p.gradYear, clock)} />
            ))}
          </span>
          <span>
            <b>In your class</b>{' '}
            <span>{classmates.length > 3 ? `${classmates[0]!.name}, ${classmates[1]!.name} and ${classmates.length - 2} more` : nameList(classmates.map((p) => p.name))}</span>
          </span>
        </div>
      )}
    </section>
  );
}
