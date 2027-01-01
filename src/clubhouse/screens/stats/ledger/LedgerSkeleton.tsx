import type { ReactNode } from 'react';
import { CalendarDays, Flag, Grid3x3, Medal, ShieldAlert, Users } from 'lucide-react';
import { BrassSeat } from '../../../ui/Brass';
import { Skeleton, SkelLine } from '../../../ui/States';
import { LEDGER_PILLARS } from './ledger-pillars';
import { LedgerDot } from './LedgerParts';
import '../../../styles/stats-ledger.css';

/*
 * The Strokes ledger while it loads (flag clubhouse_team_stats_ledger on): its own cards in their loaded slots, titles drawn,
 * figures and bodies as the shared static bars (.ch-skel, var(--ch-skel-base)), no shimmer. The page's busy frame around it
 * (the head, the real switch held still) is the route skeleton's; this is only the body, desk or phone.
 */

/** Heights are the loaded cards' own (getBoundingClientRect at 1440 and 402 on the preview, 2027-01-01), so nothing shifts as it lands. */
const tall = (px: number) => ({ height: `calc(${px} * var(--ch-type-k))` });

/** `lead`: what stands before the title when it lands, a pillar's dot or a card's brass seat, so the title doesn't step across. */
function Card({ title, children, className = '', height, lead }: { title: string; children: ReactNode; className?: string; height: number; lead?: ReactNode }) {
  return (
    <div className={'ch-stl-card ch-stl-skel ' + className} style={tall(height)}>
      {lead ? (
        <span className="ch-stl-skel__head">
          {lead}
          <h3 className="ch-stl-title">{title}</h3>
        </span>
      ) : (
        <h3 className="ch-stl-title">{title}</h3>
      )}
      {children}
    </div>
  );
}

/** Rows in waiting: a dot for a leg or a pillar, a portrait's circle for a player. */
const rows = (n: number, width: number, lead: 10 | 28 = 10) =>
  Array.from({ length: n }, (_, i) => (
    <span key={i} className="ch-stl-skel__row" aria-hidden="true">
      <Skeleton width={lead} height={lead} radius={lead / 2} />
      <SkelLine line={18} bar={12} width={width} />
      <Skeleton width={36} height={16} />
    </span>
  ));

const TILES = [
  ['Biggest movers', 219, Users],
  ['Best round this season', 192, Medal],
  ['Up next', 224, CalendarDays],
] as const;

const SCORING_CARDS = [
  ['When and where', 407, Flag],
  ['What a round is made of', 439, Grid3x3],
  ['Strokes to save', 388, ShieldAlert],
] as const;

/** The desk: hero 8 and legs 4, the five pillars, the heat table 9 and the tiles 3 (LedgerDesk's grid). */
export function LedgerDeskSkeleton() {
  return (
    <div className="ch-stl ch-stl--desk" data-ch-ledger-skel="desk">
      <div className="ch-stl-row1">
        <Card title="Team strokes gained a round" className="ch-br-frame" height={620}>
          <Skeleton width={120} height={56} />
          <SkelLine line={20} bar={14} width={220} />
          <SkelLine line={20} bar={14} width="80%" />
          <Skeleton width="100%" height={250} shape="solid" />
          <SkelLine line={20} bar={14} width={180} />
        </Card>
        <Card title="Where the strokes go" height={620}>
          {rows(5, 120)}
          <span className="ch-stl-start ch-stl-skel__start" aria-hidden="true" />
        </Card>
      </div>
      <div className="ch-stl-pillars">
        {LEDGER_PILLARS.map((p) => (
          <Card key={p.id} title={p.name} className="is-small" height={297} lead={<LedgerDot token={p.token} square={p.kind.type === 'score'} />}>
            <Skeleton width={64} height={28} />
            <SkelLine line={18} bar={12} width={120} />
            <Skeleton width="100%" height={28} shape="solid" />
          </Card>
        ))}
      </div>
      <div className="ch-stl-row3">
        <Card title="Every player, every part of the game" className="is-rows" height={622}>
          {rows(7, 180, 28)}
        </Card>
        <div className="ch-stl-tiles">
          {TILES.map(([title, height, icon]) => (
            <Card key={title} title={title} className="is-small" height={height} lead={<BrassSeat icon={icon} />}>
              <SkelLine line={20} bar={14} width={140} />
              <Skeleton width={64} height={28} />
            </Card>
          ))}
        </div>
      </div>
      <div className="ch-stl-row4">
        {SCORING_CARDS.map(([title, , icon]) => (
          <Card key={title} title={title} height={443} lead={<BrassSeat icon={icon} />}>
            {rows(4, 120)}
          </Card>
        ))}
      </div>
    </div>
  );
}

/** The phone: hero, the tile carousel, the five pillars as one list, Where the strokes go, the players as one list (LedgerPhone's column). */
export function LedgerPhoneSkeleton() {
  return (
    <div className="ch-stl ch-stl--phone" data-ch-ledger-skel="phone">
      <Card title="Team strokes gained a round" className="ch-br-frame" height={557}>
        <Skeleton width={110} height={48} />
        <SkelLine line={20} bar={14} width={200} />
        <SkelLine line={20} bar={14} width="92%" />
        <SkelLine line={20} bar={14} width="70%" />
        <Skeleton width="100%" height={180} shape="solid" />
        <SkelLine line={20} bar={14} width={170} />
        <SkelLine line={20} bar={14} width="86%" />
      </Card>
      <span className="ch-stl-start" style={tall(245)} aria-hidden="true" />
      <div className="ch-stl-tiles is-phone">
        {TILES.map(([title, , icon]) => (
          <Card key={title} title={title} className="is-small" height={184} lead={<BrassSeat icon={icon} />}>
            <SkelLine line={20} bar={14} width={100} />
            <Skeleton width={56} height={24} />
          </Card>
        ))}
      </div>
      <h2 className="ch-shs-sech">Five pillars</h2>
      <div className="ch-stl-card ch-stl-skel is-rows" style={tall(374)}>
        {rows(5, 140)}
      </div>
      <Card title="Where the strokes go" height={334}>
        {rows(5, 110)}
      </Card>
      <h2 className="ch-shs-sech">Scoring</h2>
      <div className="ch-stl-row4">
        {SCORING_CARDS.map(([title, height, icon]) => (
          <Card key={title} title={title} height={height} lead={<BrassSeat icon={icon} />}>
            {rows(4, 120)}
          </Card>
        ))}
      </div>
      <div className="ch-stl-sech">
        <h2 className="ch-shs-sech">Players</h2>
        <span className="ch-stl-key">strokes a round vs Tour, best ringed</span>
      </div>
      <div className="ch-stl-card ch-stl-skel is-rows" style={tall(392)}>
        {rows(7, 140, 28)}
      </div>
    </div>
  );
}
