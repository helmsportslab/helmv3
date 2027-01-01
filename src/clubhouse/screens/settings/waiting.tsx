import type { CSSProperties } from 'react';
import { BrassSeat } from '../../ui/Brass';
import { Skeleton, SkelLine } from '../../ui/States';
import { TileLoading } from '../../ui/Tile';
import { CARD_ICON, groupIcon } from './section-look';
import { DESK_SHAPE, PHONE_SHAPE, type SkelBlock, type SkelCard, type SkelGroup } from './skeleton-shape';

/**
 * A card or a group while its words are still on the way: the title and the line under it, over blocks as tall as the
 * loaded ones (skeleton-shape.ts). The route's loading page is made of these, and so is a card that reads for itself once
 * the page is open (Live rounds, During class, Course location), so it holds its place and nothing below it moves.
 */

/** A height the loaded words take, which grows with the reader's text size as they do. */
export const tall = (h: number): CSSProperties => ({ height: `calc(${h} * var(--ch-type-k))` });

function Block({ b }: { b: SkelBlock }) {
  if (b.as === 'photo') {
    return (
      <div className="ch-set-photo" style={tall(80)}>
        <Skeleton width={64} height={64} radius={32} />
        <span className="ch-set-skel-lines">
          <Skeleton width={60} height={12} />
          <Skeleton width={280} height={11} />
          <Skeleton width={104} height={26} radius={13} />
        </span>
      </div>
    );
  }
  if (b.as === 'fields') {
    return (
      <div className="ch-set-grid" style={{ paddingBottom: b.help }}>
        {b.rows.flatMap((n, r) =>
          Array.from({ length: n }, (_, i) => (
            <span key={`${r}-${i}`} className={'ch-set-skel-field' + (n === 1 && (b.wide || b.rows.length !== r + 1) ? ' ch-set-span2' : '')} style={tall(66)}>
              <Skeleton width={96} height={12} />
              <i />
            </span>
          )),
        )}
      </div>
    );
  }
  if (b.as === 'sliders') {
    return (
      <div className="ch-set-skel-stack" style={tall(b.h)}>
        {Array.from({ length: b.n }, (_, i) => (
          <span key={i} className="ch-set-skel-lines">
            <Skeleton width={150} height={12} />
            <Skeleton width="62%" height={11} />
            <Skeleton width="100%" height={4} radius={2} />
          </span>
        ))}
      </div>
    );
  }
  if (b.as === 'table') {
    return (
      <div className="ch-set-skel-stack" style={tall(b.h)}>
        {Array.from({ length: b.n }, (_, i) => (
          <span key={i} className="ch-set-skel-lines">
            <Skeleton width={i % 2 ? 170 : 130} height={12} />
          </span>
        ))}
      </div>
    );
  }
  if (b.as === 'well') return <div className="ch-inset" style={{ ...tall(b.h), padding: 0 }} />;
  if (b.as === 'line') {
    return (
      <div className="ch-set-skel-stack" style={tall(b.h)}>
        <Skeleton width={52} height={11} />
      </div>
    );
  }
  return (
    <div className="ch-set-row" style={{ ...tall(b.h), boxSizing: 'border-box', minHeight: 0 }}>
      <span className="ch-set-skel-lines">
        <Skeleton width={150} height={12} />
        {b.help && <Skeleton width={260} height={11} />}
      </span>
      {!b.plain && <Skeleton width={40} height={23} radius={12} />}
    </div>
  );
}

export function PhoneGroup({ g }: { g: SkelGroup }) {
  const GroupMark = g.title ? groupIcon(g.title) : undefined;
  return (
    <div className="ch-setm-group" aria-busy="true">
      {g.title && (
        <div className="ch-setm-ghead">
          {GroupMark && <BrassSeat icon={GroupMark} />}
          <h2 className="ch-setm-gh">{g.title}</h2>
        </div>
      )}
      <div className="ch-setm-card">
        {g.rows.map((h, i) => (
          <div key={i} className="ch-setm-row" style={{ ...tall(h), cursor: 'default' }}>
            <span className="ch-setm-row__l">
              <Skeleton width={i % 2 ? 104 : 130} height={13} />
            </span>
            <Skeleton width={h > 100 ? 40 : 60} height={12} />
          </div>
        ))}
      </div>
      {g.note && (
        <div className="ch-setm-note">
          <Lines n={g.note} line={19} />
        </div>
      )}
    </div>
  );
}

export const Lines = ({ n, line }: { n: number; line: number }) => Array.from({ length: n }, (_, i) => <SkelLine key={i} line={line} bar={10} width={i === n - 1 ? '58%' : '94%'} />);

/** Desktop: one card in waiting. */
export function WaitingCard({ c }: { c: SkelCard }) {
  const LeadMark = CARD_ICON[c.title];
  if (c.lead)
    return (
      <section className="ch-feat ch-set-lead ch-br-green ch-br-frame" style={{ ...tall(c.lead), boxSizing: 'border-box' }} aria-busy="true">
        <div className="ch-set-lead__k">
          {LeadMark && <BrassSeat icon={LeadMark} tone="foil" />}
          <h2 className="ch-set-lead__t">{c.title}</h2>
        </div>
      </section>
    );
  return (
    <TileLoading title={c.title} icon={CARD_ICON[c.title]} rank={c.title === 'Team set-up' ? 'rim' : undefined} className={'ch-set-card' + (c.title === 'Danger zone' ? ' is-danger' : '')}>
      {c.sub && <div className="ch-set-card__sub">{c.sub}</div>}
      <div className="ch-set-stackbody" aria-hidden>
        {c.body.map((b, i) => (
          <Block key={i} b={b} />
        ))}
      </div>
    </TileLoading>
  );
}

/** The cards that read for themselves, by the section they are in. */
const LATE = { live: ['player', 'golf', 'Live rounds'], hold: ['player', 'notifications', 'During class'], course: ['coach', 'team', 'Course location'] } as const;

export function LateCard({ of }: { of: keyof typeof LATE }) {
  const [role, section, title] = LATE[of];
  const c = DESK_SHAPE[role][section]?.find((x) => x.title === title);
  return c ? <WaitingCard c={c} /> : null;
}

/** Phone: the same, as a group. */
export function LateGroup({ of }: { of: keyof typeof LATE }) {
  const [role, section, title] = LATE[of];
  const g = PHONE_SHAPE[role][section]?.groups.find((x) => x.title === title);
  return g ? <PhoneGroup g={g} /> : null;
}
