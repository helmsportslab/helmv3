import { signsOf, type CoachSigns } from '@/lib/crm/coach-signs';
import { cn } from '@/lib/utils';
import { daysAgo } from './coach-words';

/** What a coach did that matters most, and when. Blank when there is nothing: a word on every row would hide the few that matter. */
export function SignWord({ signs }: { signs?: CoachSigns }) {
  const did = signsOf(signs);
  const [first] = did;
  if (!first) return <span className="sr-only">Nothing yet</span>;
  return (
    <span className="block min-w-0" title={did.map((s) => `${s.label} ${daysAgo(s.at).toLowerCase()}`).join(', ')}>
      <span className={cn('block truncate', first.strong && 'crm-strong')}>{first.short}</span>
      <span className="crm-row-line">{daysAgo(first.at)}</span>
    </span>
  );
}
