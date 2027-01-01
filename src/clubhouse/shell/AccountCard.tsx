'use client';

import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { Avatar } from '../ui/Avatar';
import { StatFigure } from '../ui/Brass';
import { Icon } from '../ui/Icon';
import type { ChRole } from './nav';
import { useSectionMenu } from './section-menu-state';

/** What the card counts for each role, in order: the menu's own tiles, so both always agree. */
const FIGURES: Record<ChRole, readonly string[]> = { coach: ['stats', 'calendar', 'roster'], player: ['stats', 'rounds', 'calendar', 'hub'] };
/**
 * Who is signed in, at the head of the phone's account sheet (More detail, 1 Jan 2027): their coin in a brass rim on the
 * feature card's green, their part and team, and up to three figures from the section menu's reads, each opening the page
 * that explains it. The name opens Settings, as the row it replaces did.
 */
export function AccountCard({ role, user, onGo }: { role: ChRole; user: { name: string; teamName?: string | null; headCoach?: boolean }; onGo: () => void }) {
  const tiles = useSectionMenu().model?.tiles ?? [];
  const figures = FIGURES[role].flatMap((id) => {
    const t = tiles.find((x) => x.id === id);
    // A tile says what its figure counts only when it has one.
    return t?.says ? [{ id, href: t.href, value: t.figure, label: t.says }] : [];
  }).slice(0, 3);
  return (
    <div className="ch-acard ch-br-green">
      <Link data-ctl="CTL-P001-002" href="/golf/dashboard/settings" className="ch-acard__me" onClick={onGo}>
        <span className="ch-acard__coin">
          <Avatar name={user.name} size="lg" />
        </span>
        <span className="ch-acard__tx">
          <b>{user.name}</b>{' '}
          <span>{[role === 'coach' ? (user.headCoach ? 'Head coach' : 'Coach') : 'Player', user.teamName].filter(Boolean).join(' · ')}</span>
        </span>
        <span className="ch-acard__go">
          Settings
          <Icon icon={ChevronRight} size={16} />
        </span>
      </Link>
      {figures.length > 0 && (
        <div className="ch-acard__figs">
          {figures.map((f) => (
            <Link data-ctl="CTL-P001-104" key={f.id} href={f.href} className="ch-acard__fig" onClick={onGo}>
              <StatFigure label={f.label} value={f.value} />
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
