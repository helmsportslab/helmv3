import type { CoachEnrollmentSummary } from '@/app/golf/actions/crm-sequences';
import { StatusWord } from '../coaches/StatusWord';
import { isEnrollmentStalled } from '../enrollment-state';

/** Where a coach is in an email sequence, so whoever works the list by hand can see who is already handled. */
export function SequenceEnrollmentBadge({ summary }: { summary?: CoachEnrollmentSummary | null }) {
  if (!summary || summary.status === 'stopped') return <span className="sr-only">Not in a sequence</span>;
  if (summary.status === 'paused') return <StatusWord dot="bg-fw-warning" title="Paused in the sequence">Paused</StatusWord>;
  if (summary.status === 'completed') return <StatusWord dot="bg-accent-700" title="Every email in the sequence was sent">Finished</StatusWord>;
  if (isEnrollmentStalled(summary)) {
    return (
      <StatusWord dot="bg-border-strong" title="In a sequence that has stopped sending. Logging a call or email takes them out of it.">Stalled</StatusWord>
    );
  }
  const step = summary.current_step ?? 0;
  return step >= 1
    ? <StatusWord dot="bg-accent-400" title={`Email ${step} of the sequence was sent`}>{`Email ${step} sent`}</StatusWord>
    : <StatusWord dot="bg-border-strong" title="In a sequence, nothing sent yet">Queued</StatusWord>;
}
