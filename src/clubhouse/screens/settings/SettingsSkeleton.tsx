'use client';

import { ChevronRight } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import type { CSSProperties } from 'react';
import { PageHeader } from '../../ui/Header';
import { Icon } from '../../ui/Icon';
import { LargeTitle } from '../../ui/LargeTitle';
import { Skeleton, SkelLine } from '../../ui/States';
import { TileLoading } from '../../ui/Tile';
import '../../styles/settings.css';
import { useClubhouseRole } from '../../shell/context';
import { parseSection, SECTIONS, type ChSettingsSection } from './model';
import { SECTION_ICON, SECTION_SUMMARY } from './section-look';
import { DESK_SHAPE, PHONE_SHAPE, type SkelBlock, type SkelGroup } from './skeleton-shape';

/**
 * The route's loading.tsx. `?section=` (or the route's own section: Notifications, a coach's CoachHelm) decides which
 * section the skeleton draws: marked on the desktop's rail with its cards, and on a phone pushed open, as Settings opens a
 * section the address names, instead of the list (GAP-S-17).
 */
export function SettingsRouteSkeleton({ section }: { section?: ChSettingsSection } = {}) {
  const role = useClubhouseRole() === 'player' ? 'player' : 'coach';
  const query = useSearchParams().get('section');
  const asked = section ?? query;
  const parsed = parseSection(asked, role);
  return <SettingsSkeleton role={role} section={parsed} opened={asked === parsed} />;
}

/** A height the loaded words take, which grows with the reader's text size as they do. */
const tall = (h: number): CSSProperties => ({ height: `calc(${h} * var(--ch-type-k))` });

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

function PhoneGroup({ g }: { g: SkelGroup }) {
  return (
    <div className="ch-setm-group">
      {g.title && (
        <div className="ch-setm-ghead">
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

const Lines = ({ n, line }: { n: number; line: number }) => Array.from({ length: n }, (_, i) => <SkelLine key={i} line={line} bar={10} width={i === n - 1 ? '58%' : '94%'} />);

/**
 * Route skeleton: the finished page with only its words missing. The page's title, the section list and each card's title
 * and caption are known before the read, so they are here; bars stand for the rest at the loaded heights
 * (skeleton-shape.ts). On a phone, the list, or the section the address opened (switched in CSS, since this renders on the
 * server).
 */
export function SettingsSkeleton({ role = 'coach', section = 'account', opened = false }: { role?: 'coach' | 'player'; section?: ChSettingsSection; opened?: boolean } = {}) {
  const rail = SECTIONS[role];
  const cards = DESK_SHAPE[role][section] ?? [];
  const phone = PHONE_SHAPE[role][section];
  return (
    <main className="ch-set" data-canopy="" aria-busy="true" aria-label="Loading settings" data-ch-code="CH-8401" data-section={section}>
      <div className="ch-set-skel-desk">
        <PageHeader className="ch-set-head" look="home" large={false} eyebrow={<SkelLine line={19} bar={12} width={120} />} title="Settings" meta={<SkelLine line={21} bar={12} width={230} />} />
        <div className="ch-set-layout">
          <div className="ch-set-rail" aria-hidden>
            {rail.map((s) => (
              <div key={s.id} className={'ch-set-rail__i' + (s.id === section ? ' is-on' : '')}>
                <Icon icon={SECTION_ICON[s.id]} size={16} />
                <span>
                  <b>{s.label}</b>
                  <span>{s.hint}</span>
                </span>
              </div>
            ))}
          </div>
          <div className="ch-set-stack">
            {cards.map((c) => (
              <TileLoading key={c.title} title={c.title} className={'ch-set-card' + (c.title === 'Danger zone' ? ' is-danger' : '')}>
                {c.sub && <div className="ch-set-card__sub">{c.sub}</div>}
                <div className="ch-set-stackbody" aria-hidden>
                  {c.body.map((b, i) => (
                    <Block key={i} b={b} />
                  ))}
                </div>
              </TileLoading>
            ))}
          </div>
        </div>
      </div>
      {/* The phone's list in the live page's own classes (SettingsPhone), so nothing moves when the list arrives. */}
      <div className="ch-setm-skel" aria-hidden data-opened={opened ? '' : undefined}>
        <div className="ch-setm-page">
          <div className="ch-setm-title ch-head--home">
            <LargeTitle as="p" hidden>
              {opened ? (rail.find((s) => s.id === section)?.label ?? 'Settings') : 'Settings'}
            </LargeTitle>
          </div>
          {opened && phone ? (
            <>
              {phone.lead && (
                <div className="ch-setm-lead">
                  <Lines n={phone.lead} line={20} />
                </div>
              )}
              {phone.invite && <Skeleton shape="feature" width="100%" height={188} radius={16} />}
              {phone.groups.map((g, i) => (
                <PhoneGroup key={i} g={g} />
              ))}
            </>
          ) : (
            <>
              <div className="ch-setm-id" style={{ cursor: 'default' }}>
                <Skeleton width={56} height={56} radius={28} />
                <span className="ch-setm-id__b">
                  <SkelLine line={22} bar={15} width={140} />
                  <SkelLine line={20} bar={12} width={190} />
                </span>
              </div>
              <div className="ch-setm-group">
                <div className="ch-setm-card">
                  {rail.map((s) => (
                    <div key={s.id} className="ch-setm-row has-tile" style={{ cursor: 'default' }}>
                      <span className="ch-setm-tile">
                        <Icon icon={SECTION_ICON[s.id]} size={17} />
                      </span>
                      <span className="ch-setm-row__l">{s.label}</span>
                      <span className="ch-setm-row__v">{SECTION_SUMMARY[role][s.id]}</span>
                      <Icon icon={ChevronRight} size={16} className="ch-setm-chev" />
                    </div>
                  ))}
                </div>
              </div>
              <PhoneGroup g={{ title: 'Help and legal', rows: [58, 58, 58, 58] }} />
              <div className="ch-setm-group is-end">
                <div className="ch-setm-signout">Sign out</div>
              </div>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
