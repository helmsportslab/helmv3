'use client';

import { ChevronRight } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { PageHeader } from '../../ui/Header';
import { Icon } from '../../ui/Icon';
import { LargeTitle } from '../../ui/LargeTitle';
import { Skeleton, SkelLine } from '../../ui/States';
import '../../styles/settings.css';
import { useClubhouseRole } from '../../shell/context';
import { parseSection, SECTIONS, type ChSettingsSection } from './model';
import { SECTION_ICON, SECTION_SUMMARY } from './section-look';
import { DESK_SHAPE, PHONE_SHAPE } from './skeleton-shape';
import { Lines, PhoneGroup, WaitingCard } from './waiting';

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
              <WaitingCard key={c.title} c={c} />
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
