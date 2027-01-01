'use client';

import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { Avatar } from '../ui/Avatar';
import { Icon } from '../ui/Icon';
import type { MenuTile } from './menu-data';
import type { ChRole } from './nav';
import { useSectionMenu } from './section-menu-state';

/** What the card counts for each role, in order: the menu's own tiles, so both always agree. */
const FIGURES: Record<ChRole, readonly string[]> = { coach: ['stats', 'calendar', 'roster'], player: ['stats', 'rounds', 'calendar', 'hub'] };
const NUMBER = /^\d+(\.\d+)?\+?$/;

/** "74.2 average", "3 this week", "9 players": a tile that says a word or has nothing yet gives no figure. */
function figureOf(t: MenuTile): { value: string; label: string } | null {
  if (!NUMBER.test(t.figure)) return null;
  if (t.id === 'stats' || t.id === 'rounds') return { value: t.figure, label: t.unit ? 'last round' : 'average' };
  if (t.id === 'hub') return t.figure === '0' ? null : { value: t.figure, label: 'to read' };
  return t.unit ? { value: t.figure, label: t.unit } : null;
}

/**
 * Who is signed in, at the head of the phone's account sheet (More detail, 1 Jan 2027): their coin in a brass rim on the
 * feature card's green, their part and team, and up to three figures from the section menu's reads, each opening the page
 * that explains it. The name opens Settings, as the row it replaces did.
 */
export function AccountCard({ role, user, onGo }: { role: ChRole; user: { name: string; teamName?: string | null; headCoach?: boolean }; onGo: () => void }) {
  const tiles = useSectionMenu().model?.tiles ?? [];
  const figures = FIGURES[role].flatMap((id) => {
    const t = tiles.find((x) => x.id === id);
    const f = t && figureOf(t);
    return f ? [{ ...f, id, href: t.href }] : [];
  }).slice(0, 3);
  return (
    <div className="ch-acard">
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
              <b className="ch-num">{f.value}</b> <span>{f.label}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
