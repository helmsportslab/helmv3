import { useId } from 'react';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import type { ChRoundReview } from '../../data/round-review-shape';
import { courseHref } from '../../data/course-key';
import { rebuiltHref } from '../../shell/nav';
import { Icon } from '../../ui/Icon';

/**
 * P-7 E1, E1b: the round's course, and the way to the player's history there. The name itself is the link, in the
 * masthead's title for the player and under the player's name for a coach; what it opens ("Your history at Finley · 6
 * rounds") is said to a screen reader. Plain text when there is no history to open: a first round there, a round with no
 * course, or a history that didn't load.
 */
export function CourseLink({ review: r, coach, 'data-ctl': ctl }: { review: ChRoundReview; coach: boolean; 'data-ctl'?: string }) {
  const id = useId();
  const c = r.history?.course;
  const href = c && c.rounds >= 2 ? rebuiltHref(courseHref(c.key, coach ? { player: r.playerId } : {}), coach ? 'coach' : 'player') : null;
  if (!c || !href) return <span className="ch-rv-crs">{r.course}</span>;
  const first = r.playerName?.split(' ')[0] ?? null;
  const whose = coach ? (first ? `${first}’s` : 'Their') : 'Your';
  return (
    <>
      <Link data-ctl={ctl ?? 'CTL-P011-018'} className="ch-rv-crs is-link" href={href} aria-describedby={id}>
        {r.course}
        <Icon icon={ChevronRight} size={16} className="ch-rv-crs__go" />
      </Link>
      <span id={id} hidden>
        {`${whose} history at ${c.name} · ${c.rounds} rounds`}
      </span>
    </>
  );
}

/** E2: the player's first round at this course, said quietly where the records go. */
export function FirstHere({ review: r }: { review: ChRoundReview }) {
  const c = r.history?.course;
  return c && c.rounds < 2 ? <span className="ch-rv-first">First round at {c.name}</span> : null;
}
