'use client';

import { CalendarDays, ChartColumn, ChartLine, SearchCheck, Contact, Flag, History, Link2, ListChecks, NotebookPen, Rows3, Trophy, Users, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { SkelRows, Skeleton } from '../../ui/States';
import { TileLoading } from '../../ui/Tile';
import '../../styles/tournaments-lineup.css';
import '../../styles/tournaments-player.css';
import '../../styles/tournaments-season.css';

export type TourBarsView = 'home' | 'desk' | 'review' | 'form' | 'lineup' | 'live' | 'compare' | 'history' | 'links' | 'player' | 'player-event';

const Feature = ({ height }: { height: number }) => <Skeleton width="100%" height={height} radius={16} shape="feature" />;
const Strip = ({ height = 44, width = '100%' }: { height?: number; width?: number | string }) => <Skeleton width={width} height={height} radius={12} />;
/** A chart in waiting: its figure, then its columns on their line. */
const Plot = ({ height }: { height: number }) => (
  <div className="ch-tour-wait-plot" style={{ height }}>
    {[56, 84, 40, 68, 52].map((h, i) => (
      <Skeleton key={i} width="12%" height={`${h}%`} radius={4} />
    ))}
  </div>
);
/** A card with no title of its own (the team's score, the comparison's sides): its face, with bars for its words. */
const Card = ({ height, children }: { height: number; children: ReactNode }) => (
  <div className="ch-tile ch-tour-wait" style={{ minHeight: height }} aria-hidden="true">
    {children}
  </div>
);

const Cols = ({ table = false, left, right }: { table?: boolean; left: ReactNode; right: ReactNode }) => (
  <div className={'ch-tour-cols is-two' + (table ? ' is-table' : '')}>
    <div className="ch-tour-col">{left}</div>
    <div className="ch-tour-col">{right}</div>
  </div>
);
/** A card that opens on a figure and its chart. */
const ChartCard = ({ title, icon, rank, height }: { title: string; icon: LucideIcon; rank?: 'lead' | 'rim'; height: number }) => (
  <TileLoading title={title} icon={icon} rank={rank}>
    <Skeleton width={180} height={34} radius={8} />
    <Plot height={height - 50} />
  </TileLoading>
);

/**
 * Each view in waiting: the cards it opens on, in their loaded order, with the titles that are already known. The route's
 * loading.tsx and the screen's own loading state both draw these, so the page never changes shape between the two.
 */
const BODIES: Record<TourBarsView, (phone: boolean, editing: boolean) => ReactNode> = {
  home: (phone) => (
    <>
      {phone ? (
        <>
          <Feature height={440} />
          <TileLoading title="Coming up" icon={CalendarDays} rows={1} trail />
          <ChartCard title="Team scoring" icon={ChartColumn} rank="rim" height={280} />
        </>
      ) : (
        <Cols
          left={
            <>
              <Feature height={408} />
              <ChartCard title="Team scoring" icon={ChartColumn} rank="rim" height={320} />
            </>
          }
          right={
            <>
              <TileLoading title="Coming up" icon={CalendarDays} rows={1} trail />
              <TileLoading title="Who counts" icon={ListChecks} rows={6} lead trail />
              <TileLoading title="Against the field" icon={Trophy} rows={3} trail />
            </>
          }
        />
      )}
      {!phone && <TileLoading title="Season ledger" icon={Rows3} rows={5} trail />}
    </>
  ),
  desk: (phone) => (
    <>
      <Strip width={phone ? '100%' : 460} height={phone ? 44 : 42} />
      {phone ? <TileLoading title="Who counted" icon={ListChecks} rank="lead" rows={5} trail /> : <Cols table left={<TileLoading title="Who counted" icon={ListChecks} rank="lead" rows={7} trail />} right={<Card height={220}><SkelRows rows={4} trail /></Card>} />}
    </>
  ),
  review: (phone) => {
    const main = (
      <>
        <TileLoading title="What the rounds show" icon={SearchCheck} rank="lead" rows={4} trail />
        <TileLoading title="Notes and reflections" icon={NotebookPen} rows={3} lead />
      </>
    );
    return phone ? main : <Cols table left={main} right={<Card height={220}><SkelRows rows={4} trail /></Card>} />;
  },
  form: (phone, editing) => (
    <div className="ch-tour-lu-form__body">
      <TileLoading title="Details">
        <div className="ch-tour-wait__f">
          {Array.from({ length: phone ? 5 : 6 }, (_, i) => (
            <Strip key={i} height={phone ? 44 : 40} />
          ))}
        </div>
      </TileLoading>
      {!phone && <TileLoading title={editing ? 'Changes' : 'Summary'} rows={1} />}
    </div>
  ),
  lineup: () => (
    <div className="ch-tour-lu-cols">
      <TileLoading title="Playing" icon={Users} rank="lead" rows={5} lead trail />
      <div className="ch-tour-col">
        <ChartCard title="This lineup" icon={ChartColumn} height={190} />
        <TileLoading title="Roster" icon={Contact} rows={5} lead trail />
      </div>
    </div>
  ),
  live: (phone) => (
    <>
      <Feature height={phone ? 212 : 122} />
      {phone ? <TileLoading title="Lineup" icon={Users} rank="rim" rows={5} lead trail /> : <Cols table left={<TileLoading title="Lineup" icon={Users} rank="rim" rows={5} lead trail />} right={<TileLoading title="The field" icon={Trophy} rows={6} trail />} />}
    </>
  ),
  compare: (phone) => (
    <>
      <Feature height={phone ? 212 : 122} />
      <div className="ch-tour-wait__two">
        {['a', 'b'].map((side) => (
          <Card key={side} height={phone ? 146 : 196}>
            <Skeleton width="60%" height={18} />
            <Skeleton width="80%" height={12} />
          </Card>
        ))}
      </div>
      <Card height={phone ? 280 : 208}>
        {phone ? <SkelRows rows={4} trail /> : <Plot height={130} />}
      </Card>
    </>
  ),
  history: (phone) => (
    <>
      {phone ? (
        <TileLoading title="Across seasons" icon={ChartLine} rank="lead" rows={7} trail />
      ) : (
        <TileLoading title="Across seasons" icon={ChartLine} rank="lead">
          <Plot height={398} />
        </TileLoading>
      )}
      <Cols left={<TileLoading title="Season by season" icon={History} rows={2} trail />} right={<TileLoading title="Teams we meet" icon={Users} rows={phone ? 4 : 6} trail />} />
      {!phone && <TileLoading title="Every event" icon={Rows3} rows={5} trail />}
    </>
  ),
  links: () => <TileLoading title="Rounds to link" icon={Link2} rank="lead" rows={4} lead trail />,
  player: (phone) => (
    <div className="ch-tour-pl-body ch-tour-pl-body--list is-two">
      <div className="ch-tour-pl-col">
        <Feature height={phone ? 242 : 187} />
        <ChartCard title="My scoring" icon={ChartColumn} rank="rim" height={290} />
      </div>
      <TileLoading title="Played" icon={Rows3} rows={3} trail />
    </div>
  ),
  'player-event': (phone) => {
    const spot = (
      <Card height={phone ? 120 : 140}>
        <Skeleton width="50%" height={18} />
        <Skeleton width="70%" height={12} />
      </Card>
    );
    const rounds = <TileLoading title="Your rounds" icon={Flag} rows={3} trail />;
    return phone ? (
      <div className="ch-tour-pl-body">
        {spot}
        {rounds}
      </div>
    ) : (
      <div className="ch-tour-pl-body ch-tour-pl-body--event">
        {rounds}
        {spot}
      </div>
    );
  },
};

export function TourBars({ view, phone, editing = false }: { view: TourBarsView; phone: boolean; editing?: boolean }) {
  return BODIES[view](phone, editing);
}
