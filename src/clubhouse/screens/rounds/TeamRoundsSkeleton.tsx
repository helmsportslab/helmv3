'use client';

import { Download, Target, TrendingUp } from 'lucide-react';
import type { CSSProperties, ReactNode } from 'react';
import { useChPhone } from '../../lib/use-phone';
import { PhoneTop } from '../../shell/phone-chrome';
import { Button, IconButton } from '../../ui/Button';
import { SearchField } from '../../ui/SearchField';
import { Segmented } from '../../ui/Segmented';
import { Select } from '../../ui/Select';
import { Skeleton } from '../../ui/States';
import { Tile } from '../../ui/Tile';
import { CardFoot } from './EventBoard';
import { RoundsHead } from './frame/RoundsHead';
import '../../styles/rounds.css';

/** The page's tabs (session key `view`): event boards, practice by day, or every round ever posted. */
export type TeamView = 'events' | 'practice' | 'all';
const VIEWS = [
  { value: 'events', label: 'Events' },
  { value: 'practice', label: 'Practice' },
  { value: 'all', label: 'All' },
] as const;
export const ALL_PLAYERS = 'all';

/** The Events, Practice, All switch, in the masthead and in the desktop's short bar. */
export function ViewSwitch({ view, onView, block }: { view: TeamView; onView: (v: TeamView) => void; block?: boolean }) {
  return <Segmented<TeamView> redraws on="green" label="Show" block={block} value={view} onChange={onView} options={VIEWS} />;
}

/** The masthead's search and player picker. The picker is as wide as the name it shows, never as its longest one. */
export function FindRounds({ phone, q, onQ, player, players, onPlayer }: { phone: boolean; q: string; onQ: (q: string) => void; player: string; players: ReadonlyArray<{ id: string; name: string }>; onPlayer: (id: string) => void }) {
  const picked = players.find((p) => p.id === player);
  return (
    <>
      <SearchField className="ch-trl-search" value={q} onChange={onQ} placeholder={!phone ? 'Event, player or course' : picked ? 'Event, course' : 'Event, player, course'} label="Search events, players or courses" />
      <span className="ch-trl-pick">
        <span className="ch-trl-pick__size" aria-hidden="true">
          {picked?.name ?? 'All players'}
        </span>
        <Select<string> label="Show rounds for" value={player} onChange={onPlayer} options={[{ value: ALL_PLAYERS, label: 'All players' }, ...players.map((p) => ({ value: p.id, label: p.name }))]} />
      </span>
    </>
  );
}

const noop = () => undefined;
const Bar = ({ w, h = 14, round }: { w: number | string; h?: number; round?: boolean }) => <Skeleton width={w} height={h} radius={round ? h : 7} />;
/** A line of words waiting: the bar in the middle of a box as tall as the line it stands for. */
const Line = ({ w, line, h }: { w: number | string; line: number; h?: number }) => (
  <span className="ch-trl-sk__line" style={{ '--ch-trl-line': line } as CSSProperties}>
    <Bar w={w} h={h} />
  </span>
);

const NAMES = [118, 104, 96, 82, 108];

function BoardWaiting({ rows, desk }: { rows: number; desk: boolean }) {
  const columns = { '--ch-trl-n': 2 } as CSSProperties;
  return (
    <Tile flush list className="ch-trl-card" title={<Line w={156} line={25} />}>
      <div className="ch-trl-sub">
        <Line w={196} line={17} h={10} />
      </div>
      <div className={'ch-trl-board' + (desk ? ' is-desk' : '')} style={columns}>
        <div className="ch-trl-br is-head">
          <span />
          <span>Player</span>
          {desk ? (
            <>
              <span />
              <span />
            </>
          ) : (
            <span />
          )}
          <span className="ch-trl-tot">Total</span>
        </div>
        {NAMES.slice(0, rows).map((w, i) => (
          <div key={i} className="ch-trl-br ch-trl-li">
            <span className="ch-trl-pos">
              <Bar w={10} h={12} />
            </span>
            <span className="ch-trl-who">
              {desk && <Bar w={28} h={28} round />}
              <Bar w={w} />
            </span>
            {desk ? (
              [0, 1].map((n) => (
                <span key={n} className="ch-trl-cell">
                  <Bar w={34} h={30} />
                </span>
              ))
            ) : (
              <span className="ch-trl-cells">
                {[0, 1].map((n) => (
                  <span key={n} className="ch-trl-cell">
                    <Bar w={34} h={30} />
                  </span>
                ))}
              </span>
            )}
            <span className="ch-trl-tot">
              <Bar w={22} h={12} />
            </span>
          </div>
        ))}
      </div>
      <CardFoot>
        <Bar w={172} h={10} />
      </CardFoot>
    </Tile>
  );
}

function PracticeWaiting({ rows }: { rows: number }) {
  return (
    <Tile flush list className="ch-trl-card" title="Practice">
      <div className="ch-trl-sub">
        <Line w={190} line={17} h={10} />
        <span className="ch-trl-sub__end">Best</span>
      </div>
      <div className="ch-trl-rows">
        {NAMES.slice(0, rows).map((w, i) => (
          <div key={i} className="ch-trl-day">
            <span className="ch-trl-row__day">
              <Bar w={42} h={12} />
            </span>
            <span className="ch-trl-row__txt">
              <Line w={w + 14} line={21} h={13} />
              <Line w={w} line={17} h={10} />
            </span>
            <Bar w={38} h={30} />
            <Bar w={14} h={14} round />
          </div>
        ))}
      </div>
      <CardFoot>
        <span className="ch-trl-sk__end">
          <Bar w={72} h={10} />
        </span>
      </CardFoot>
    </Tile>
  );
}

/** Who's moving and Behind the score: the same heads and rows, with a bar for each name, track and figure. */
function MovingWaiting({ rows }: { rows: number }) {
  return (
    <Tile flush list className="ch-trl-card ch-trw-moving" title="Who’s moving" icon={TrendingUp}>
      <div className="ch-trl-sub">
        <Line w={260} line={17} h={10} />
      </div>
      <div className="ch-trw-mv is-head" aria-hidden="true">
        <span className="ch-trl-deskonly">Player</span>
        <span className="ch-trw-mv__axis" />
        <span className="ch-trl-deskonly">Now</span>
        <span />
      </div>
      <div className="ch-trl-rows">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="ch-trw-mv ch-trl-li">
            <span className="ch-trw-mv__who">
              <Bar w={28} h={28} round />
              <span>
                <Line w={NAMES[i % NAMES.length]!} line={21} h={13} />
                <Line w={64} line={17} h={10} />
              </span>
            </span>
            <span className="ch-trw-track" />
            <Bar w={38} h={14} />
            <span />
          </div>
        ))}
      </div>
    </Tile>
  );
}
function BehindWaiting() {
  return (
    <Tile flush list className="ch-trl-card ch-trw-behind" title="Behind the score" icon={Target}>
      <div className="ch-trl-sub">
        <Line w={220} line={17} h={10} />
      </div>
      <p className="ch-trw-mid" aria-hidden="true">
        <span>Season</span>
      </p>
      <div className="ch-trw-parts">
        {['Score to par', 'Greens hit', 'Fairways hit', 'Putts', 'Rounds under par'].map((l) => (
          <div key={l} className="ch-trw-part ch-trl-li">
            <span className="ch-trw-part__l">{l}</span>
            <span className="ch-trw-part__n">
              <Bar w={44} h={16} />
            </span>
            <span className="ch-trw-track is-mid" />
            <span className="ch-trw-part__a">
              <Bar w={70} h={10} />
            </span>
            <span className="ch-trw-part__d">
              <Line w={80} line={17} h={10} />
            </span>
          </div>
        ))}
      </div>
    </Tile>
  );
}

/**
 * Loading Team rounds (CH-11413): the finished page with only its words missing, in the same boxes, so nothing moves as the
 * page lands. The masthead, the switch and the card titles that never change are real; nothing here can be pressed yet.
 */
export function TeamRoundsSkeleton() {
  const phone = useChPhone();
  const still = (is: ReactNode) => (
    <div className={phone ? 'ch-trl-tools' : 'ch-trl-tools is-desk ch-br-seg'} inert>
      {is}
    </div>
  );
  const find = <FindRounds phone={phone} q="" onQ={noop} player={ALL_PLAYERS} players={[]} onPlayer={noop} />;
  const tab = <ViewSwitch view="events" onView={noop} block={phone} />;
  return (
    <main className="ch-tiles-page ch-trl is-loading" aria-busy="true" aria-label="Loading team rounds" data-ch-code="CH-11413" data-canopy="">
      {phone && <PhoneTop start heading={false} title="Rounds" />}
      <RoundsHead
        loading
        title={phone ? 'This season' : 'Rounds'}
        titleId="ch-trd-title"
        sub="Since August 1"
        layout="side"
        chart={
          <div className="ch-trw-line" aria-hidden="true">
            <p className="ch-trw-line__h">
              <span>Team average at each event</span>
            </p>
            <div className="ch-trw-line__in">
              <div className="ch-trw-line__plot" />
            </div>
          </div>
        }
        actions={
          phone ? (
            <div inert>
              <IconButton data-ctl="CTL-P011-258" variant="secondary" icon={Download} label="Export rounds" />
            </div>
          ) : undefined
        }
        view={phone ? <div inert>{tab}</div> : undefined}
        tools={still(
          phone ? (
            find
          ) : (
            <>
              {find}
              {tab}
              <Button data-ctl="CTL-P011-259" variant="secondary" leftIcon={Download}>
                Export
              </Button>
            </>
          ),
        )}
        figures={phone ? undefined : ['Counted rounds', 'Under par', 'Low'].map((label) => ({ label, value: '' }))}
      />
      <div className="ch-tiles ch-trl-page" aria-hidden="true">
        {phone ? (
          <>
            <BoardWaiting rows={5} desk={false} />
            <BehindWaiting />
            <MovingWaiting rows={5} />
            <BoardWaiting rows={3} desk={false} />
            <PracticeWaiting rows={3} />
          </>
        ) : (
          <>
            <div className="ch-trb-main">
              <div className="ch-trb-top">
                <BoardWaiting rows={5} desk />
                <BehindWaiting />
              </div>
            </div>
            <div className="ch-trb-main">
              <div className="ch-trw-pair">
                <MovingWaiting rows={9} />
                <PracticeWaiting rows={5} />
              </div>
            </div>
            <Tile flush list className="ch-trl-card" title="Earlier events">
              <div className="ch-trl-sub">
                <Line w={176} line={17} h={10} />
              </div>
              <div className="ch-trl-rows">
                <div className="ch-trl-ev is-head">
                  <span>Event</span>
                  <span className="ch-trl-ev__lead">Leading three</span>
                  <span className="ch-trl-ev__team">Team average</span>
                </div>
                {NAMES.map((w, i) => (
                  <div key={i} className="ch-trl-ev">
                    <span className="ch-trl-row__txt">
                      <Line w={w + 34} line={21} h={13} />
                      <Line w={w + 60} line={17} h={10} />
                    </span>
                    {[0, 1, 2].map((n) => (
                      <Bar key={n} w="70%" h={12} />
                    ))}
                    <span className="ch-trl-ev__team">
                      <Bar w={48} h={12} />
                    </span>
                  </div>
                ))}
              </div>
            </Tile>
          </>
        )}
      </div>
    </main>
  );
}
