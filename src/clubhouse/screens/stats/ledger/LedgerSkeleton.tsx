import type { ReactNode } from 'react';
import { Skeleton, SkelLine } from '../../../ui/States';
import { LEDGER_PILLARS } from './ledger-pillars';
import '../../../styles/stats-ledger.css';

/*
 * The Strokes ledger while it loads (flag clubhouse_team_stats_ledger on): its own cards in their loaded slots, titles drawn,
 * figures and bodies as the shared static bars (.ch-skel, var(--ch-skel-base)), no shimmer. The page's busy frame around it
 * (the head, the real switch held still) is the route skeleton's; this is only the body, desk or phone.
 */

/** Heights are the loaded cards' own (getBoundingClientRect at 1440 and 390 on the preview, 2026-12-14), so nothing shifts as it lands. */
const tall = (px: number) => ({ height: `calc(${px} * var(--ch-type-k))` });

function Card({ title, children, className = '', height }: { title: string; children: ReactNode; className?: string; height: number }) {
  return (
    <div className={'ch-stl-card ch-stl-skel ' + className} style={tall(height)}>
      <h3 className="ch-stl-skel__t">{title}</h3>
      {children}
    </div>
  );
}

const rows = (n: number, width: number) =>
  Array.from({ length: n }, (_, i) => (
    <span key={i} className="ch-stl-skel__row" aria-hidden="true">
      <Skeleton width={26} height={26} radius={13} />
      <SkelLine line={18} bar={12} width={width} />
      <Skeleton width={36} height={16} />
    </span>
  ));

const TILES = [
  ['Biggest movers', 156],
  ['Best round this season', 156],
  ['Up next', 216],
] as const;

/** The desk: hero 8 and legs 4, the five pillars, the heat table 9 and the tiles 3 (LedgerDesk's grid). */
export function LedgerDeskSkeleton() {
  return (
    <div className="ch-stl ch-stl--desk" data-ch-ledger-skel="desk">
      <div className="ch-stl-row1">
        <Card title="Team strokes gained a round" className="ch-stl-skel--hero" height={399}>
          <Skeleton width={120} height={56} />
          <SkelLine line={20} bar={14} width={220} />
          <Skeleton width="100%" height={200} shape="block" />
        </Card>
        <Card title="Where the strokes go" className="ch-stl-skel--legs" height={399}>
          {rows(5, 120)}
        </Card>
      </div>
      <div className="ch-stl-pillars">
        {LEDGER_PILLARS.map((p) => (
          <Card key={p.id} title={p.name} className="ch-stl-skel--pillar" height={250}>
            <Skeleton width={64} height={28} />
            <SkelLine line={18} bar={12} width={120} />
            <Skeleton width="100%" height={28} shape="block" />
          </Card>
        ))}
      </div>
      <div className="ch-stl-row3">
        <Card title="Every player, every part of the game" className="ch-stl-skel--heat" height={517}>
          {rows(7, 180)}
        </Card>
        <div className="ch-stl-tiles">
          {TILES.map(([title, height]) => (
            <Card key={title} title={title} className="ch-stl-skel--tile" height={height}>
              <SkelLine line={20} bar={14} width={140} />
              <Skeleton width={64} height={28} />
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}

/** The phone: hero, the tile carousel, the five pillars as one list, Where the strokes go, the players as one list (LedgerPhone's column). */
export function LedgerPhoneSkeleton() {
  return (
    <div className="ch-stl ch-stl--phone" data-ch-ledger-skel="phone">
      <Card title="Team strokes gained a round" className="ch-stl-skel--hero" height={373}>
        <Skeleton width={110} height={48} />
        <SkelLine line={20} bar={14} width={200} />
        <Skeleton width="100%" height={140} shape="block" />
      </Card>
      <div className="ch-stl-tiles is-phone">
        {TILES.map(([title]) => (
          <Card key={title} title={title} className="ch-stl-skel--tile" height={226}>
            <SkelLine line={20} bar={14} width={100} />
            <Skeleton width={56} height={24} />
          </Card>
        ))}
      </div>
      <h2 className="ch-shs-sech">Five pillars</h2>
      <div className="ch-stl-card ch-stl-skel" style={tall(320)}>
        {rows(5, 140)}
      </div>
      <Card title="Where the strokes go" className="ch-stl-skel--legs" height={340}>
        {rows(5, 110)}
      </Card>
      <h2 className="ch-shs-sech">Players</h2>
      <div className="ch-stl-card ch-stl-skel" style={tall(392)}>
        {rows(7, 140)}
      </div>
    </div>
  );
}
