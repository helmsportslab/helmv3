'use client';

import type { ReactNode } from 'react';
import { SkelRows, Skeleton } from '../../ui/States';
import { TileLoading } from '../../ui/Tile';
import '../../styles/tournaments-lineup.css';
import '../../styles/tournaments-player.css';

export type TourBarsView = 'home' | 'desk' | 'review' | 'form' | 'lineup' | 'live' | 'compare' | 'history' | 'links' | 'player' | 'player-event';

const Feature = ({ height }: { height: number }) => <Skeleton width="100%" height={height} radius={16} shape="feature" />;
const Strip = ({ height = 44, width = '100%' }: { height?: number; width?: number | string }) => <Skeleton width={width} height={height} radius={12} />;
const Plot = ({ height }: { height: number }) => <Skeleton width="100%" height={height} radius={12} shape="block" />;
/** A card with no title of its own (the team's score, the comparison's sides): its face, with bars for its words. */
const Card = ({ height, children }: { height: number; children: ReactNode }) => (
  <div className="ch-tile ch-tour-wait" style={{ minHeight: height }} aria-hidden="true">
    {children}
  </div>
);

/**
 * Each view in waiting: the cards it opens on, in their loaded order, with the titles that are already known. The route's
 * loading.tsx and the screen's own loading state both draw these, so the page never changes shape between the two.
 */
const BODIES: Record<TourBarsView, (phone: boolean, editing: boolean) => ReactNode> = {
  home: (phone) => (
    <>
      <Feature height={phone ? 240 : 248} />
      <TileLoading title={phone ? 'This season' : 'Season ledger'} rows={phone ? 3 : 4} trail />
    </>
  ),
  desk: (phone) => (
    <>
      <Strip width={phone ? '100%' : 460} height={phone ? 44 : 42} />
      <TileLoading title="Who counted" rows={phone ? 5 : 7} trail />
    </>
  ),
  review: () => (
    <>
      <TileLoading title="What the rounds show" rows={4} />
      <TileLoading title="Notes and reflections" rows={3} lead />
    </>
  ),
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
      <TileLoading title="Playing" rows={5} lead trail />
      <TileLoading title="Roster" rows={5} lead trail />
    </div>
  ),
  live: (phone) => (
    <>
      <Card height={phone ? 74 : 81}>
        <Skeleton width={140} height={24} />
      </Card>
      <TileLoading title="Lineup" rows={5} lead trail />
    </>
  ),
  compare: (phone) => (
    <>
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
        <TileLoading title="Across seasons" rows={7} trail />
      ) : (
        <TileLoading title="Across seasons">
          <Plot height={398} />
        </TileLoading>
      )}
      {!phone && <TileLoading title="Every event" rows={5} trail />}
    </>
  ),
  links: () => <TileLoading title="Rounds to link" rows={4} lead trail />,
  player: (phone) => (
    <div className="ch-tour-pl-body ch-tour-pl-body--list is-two">
      <Feature height={phone ? 242 : 187} />
      <TileLoading title="Played" rows={3} trail />
    </div>
  ),
  'player-event': (phone) => {
    const spot = (
      <Card height={phone ? 120 : 140}>
        <Skeleton width="50%" height={18} />
        <Skeleton width="70%" height={12} />
      </Card>
    );
    const rounds = <TileLoading title="Your rounds" rows={3} trail />;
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
