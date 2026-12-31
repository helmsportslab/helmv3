'use client';

import { Icon } from '../../ui/Icon';
import { Plus } from 'lucide-react';
import { InlineNotice } from '../../ui/Notices';
import { Switch } from '../../ui/Switch';
import type { ChExam } from './class-status-writes';
import { ExamList } from './exams';
import '../../styles/class-awareness.css';

/**
 * P-10 class awareness: the class detail's two additions. "Use for class status" (default on; a flexible or online class
 * you don't attend at a set time should be off) and the exams added for this class, with an Add an exam row. The sheets
 * themselves (Add an exam, Remove an exam) belong to ClassDetail, which steps aside while one is open.
 */
export function ClassStatusDetail({
  enabled,
  busy,
  exams,
  examsFailed,
  examsLoading,
  onRetryExams,
  onToggle,
  onAddExam,
  onRemoveExam,
}: {
  enabled: boolean;
  busy: boolean;
  exams: readonly ChExam[];
  /** The exams didn't load: said here, never read as "none added". */
  examsFailed: boolean;
  examsLoading: boolean;
  onRetryExams: () => void;
  onToggle: (next: boolean) => void;
  onAddExam: () => void;
  onRemoveExam: (e: ChExam) => void;
}) {
  return (
    <section className="ch-ca-detail" aria-label="Class status">
      <div className="ch-ca-panel__row">
        <div>
          <p>Use for class status</p>
          <span>Turn off for online or flexible classes you don’t attend at a set time.</span>
        </div>
        <Switch checked={enabled} onChange={onToggle} label="Use for class status" hideLabel busy={busy} />
      </div>
      <button data-ctl="CTL-P012-012" type="button" className="ch-ca-panel__link" onClick={onAddExam}>
        <span>Add an exam</span>
        <Icon icon={Plus} size={14} />
      </button>
      {examsFailed && <InlineNotice code="CH-12210" title="Your exams didn’t load" body="Nothing you saved is lost. Try again." onRetry={onRetryExams} retrying={examsLoading} />}
      <ExamList exams={exams} onRemove={onRemoveExam} />
    </section>
  );
}
