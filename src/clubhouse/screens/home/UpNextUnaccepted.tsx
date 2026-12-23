'use client';

import { MessageSquare } from 'lucide-react';
import Link from 'next/link';
import type { ChHomeEvent } from '../../data/home';
import { Icon } from '../../ui/Icon';
import { chTrail } from '../../lib/track';
import { firstName } from '../../lib/names';
import { nextReplies } from './Week';

/**
 * HOME-2 (owner pick B, 3 Dec 2026, kept light by the owner the same day: "just put accept or acknowledge"): the coach's
 * Up next says how many haven't accepted, in words, and Nudges them from there. Only while the event still takes an
 * answer (`replyOpen`, the server's `replyClosedAt`) and someone hasn't given one (`awaiting`), as the desk's Next row
 * does (`nextReplies`). The Nudge only opens Messages prefilled with `nudgeDraft` (20103): it never sends. Coach only:
 * a player's card carries no `awaiting` (20804, 20806).
 */
export interface ChUpNextUnaccepted {
  /** "3 not accepted"; one player: "Eli hasn’t accepted" (HOME-12's label when two share a first name). */
  words: string;
  nudge: { href: string; label: string; aria: string } | null;
}

/** The coach's line for Up next, or null when the card keeps its plain footer (no answer asked, or none missing). */
export function upNextUnaccepted(e: ChHomeEvent, today: string | null): ChUpNextUnaccepted | null {
  const r = nextReplies(e, today);
  const awaiting = e.awaiting ?? [];
  if (!r || !awaiting.length) return null;
  const one = awaiting.length === 1 ? (awaiting[0]!.label ?? firstName(awaiting[0]!.name)) : null;
  return { words: one ? `${one} hasn’t accepted` : `${awaiting.length} not accepted`, nudge: r.nudge };
}

/** The line and its Nudge. Sits over the card's stretched title link (home.css `.ch-hm-next__tf`), so the Nudge is its own tap. */
export function UpNextUnaccepted({ u }: { u: ChUpNextUnaccepted }) {
  return (
    <span className="ch-hm-next__tf">
      <span className="ch-hm-next__counts">{u.words}</span>
      {u.nudge && (
        <Link data-ctl="CTL-P002-104" href={u.nudge.href} className="ch-hm-next__nudge" aria-label={u.nudge.aria} onClick={() => chTrail('home nudge from up next')} data-ch-press="">
          <Icon icon={MessageSquare} size={15} />
          {u.nudge.label}
        </Link>
      )}
    </span>
  );
}
