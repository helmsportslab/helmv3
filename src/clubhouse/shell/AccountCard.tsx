'use client';

import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { Avatar } from '../ui/Avatar';
import { StatFigure } from '../ui/Brass';
import { Icon } from '../ui/Icon';
import type { MenuTile } from './menu-data';
import type { ChRole } from './nav';
import { useSectionMenu } from './section-menu-state';

/** What the card counts for each role, in order: the menu's own tiles, so both always agree. */
const FIGURES: Record<ChRole, readonly string[]> = { coach: ['stats', 'calendar', 'roster'], player: ['stats', 'rounds', 'calendar', 'hub'] };

type User = { name: string; teamName?: string | null; headCoach?: boolean };

/** "Head coach · Duke". */
export const partOf = (role: ChRole, user: User): string => [role === 'coach' ? (user.headCoach ? 'Head coach' : 'Coach') : 'Player', user.teamName].filter(Boolean).join(' · ');

/**
 * Who is signed in, at the head of the account sheet and the desktop's account menu (More detail, 1 Jan 2027): their coin
 * in a brass rim on the feature card's green, their part and team, and up to three figures from the section menu's reads.
 * On the sheet each figure opens the page that explains it and the name opens Settings (`onGo`). In the menu the card is a
 * picture over the rows, which do the opening: nothing in it is pressed. A figure still being read keeps its room.
 */
export function AccountCard({ role, user, onGo }: { role: ChRole; user: User; onGo?: () => void }) {
  const tiles = useSectionMenu().model?.tiles ?? [];
  // A tile says what its figure counts only when it has one.
  const figures = FIGURES[role].flatMap((id) => tiles.filter((t) => t.id === id && (t.says || t.coming))).slice(0, 3);
  const me = (
    <>
      <span className="ch-acard__coin">
        <Avatar name={user.name} size="lg" />
      </span>
      <span className="ch-acard__tx">
        <b>{user.name}</b> <span>{partOf(role, user)}</span>
      </span>
    </>
  );
  const figure = (t: MenuTile) => t.says ? <StatFigure label={t.says} value={t.figure} /> : <FigureComing />;
  return (
    <div className="ch-acard ch-br-green" data-picture={!onGo || undefined}>
      {onGo ? (
        <Link data-ctl="CTL-P001-002" href="/golf/dashboard/settings" className="ch-acard__me" onClick={onGo}>
          {me}
          <span className="ch-acard__go">
            Settings
            <Icon icon={ChevronRight} size={16} />
          </span>
        </Link>
      ) : (
        <div className="ch-acard__me">{me}</div>
      )}
      {figures.length > 0 && (
        <div className="ch-acard__figs">
          {figures.map((t) =>
            onGo && t.says ? (
              <Link data-ctl="CTL-P001-104" key={t.id} href={t.href} className="ch-acard__fig" onClick={onGo}>
                {figure(t)}
              </Link>
            ) : (
              <div key={t.id} className="ch-acard__fig">
                {figure(t)}
              </div>
            ),
          )}
        </div>
      )}
    </div>
  );
}

/** StatFigure's two lines while the read is on its way, so the card never grows under the pointer. */
function FigureComing() {
  return (
    <span className="ch-br-fig ch-br-fig--md ch-acard__sk" aria-hidden="true">
      <span className="ch-br-fig__label">
        <i />
      </span>
      <span className="ch-br-fig__row">
        <span className="ch-br-fig__v">
          <i />
        </span>
      </span>
    </span>
  );
}
