import Link from 'next/link';
import { CalendarDays, ChevronRight } from 'lucide-react';
import { shortDate, type ChCourseNext } from '../../data/course-page-shape';
import { plural } from '../../lib/plural';
import { Icon } from '../../ui/Icon';

/** The team's next event on this course (1 Jan 2027): why the page matters now. It opens the event on Calendar. */
export function CourseNext({ next: n }: { next: ChCourseNext }) {
  const when = n.days <= 0 ? (n.days === 0 ? 'Today' : 'On now') : n.days === 1 ? 'Tomorrow' : `In ${plural(n.days, 'day')}`;
  return (
    <Link data-ctl="CTL-P011-285" prefetch={false} className="ch-tile ch-cnext" href={`/golf/dashboard/calendar?event=${n.id}`}>
      <span className="ch-ch-seat" aria-hidden="true">
        <Icon icon={CalendarDays} size={18} />
      </span>
      <span className="ch-cnext__w">
        <b>{n.title}</b> <span className="ch-num">{n.end > n.date ? `Next here, ${shortDate(n.date)} to ${shortDate(n.end)}` : `Next here, ${shortDate(n.date)}`}</span>
      </span>{' '}
      <span className="ch-cnext__d ch-num">{when}</span>
      <Icon icon={ChevronRight} size={16} />
    </Link>
  );
}
