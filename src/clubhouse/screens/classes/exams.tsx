'use client';

import { Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { shortDay, timeRange } from '../../data/classes-shape';
import { useAction } from '../../lib/use-action';
import { useChClock } from '../../lib/use-clock';
import { Button, IconButton } from '../../ui/Button';
import { Modal } from '../../ui/Modal';
import type { ChClassStatusWrites, ChExam } from './class-status-writes';

/** The player's exams still to come. `failed`: the read didn't answer, so an empty list proves nothing and the screen says so (RD-024 I-17). */
export function useExams(writes: ChClassStatusWrites | undefined, fromDay: string, enabled: boolean) {
  const [exams, setExams] = useState<ChExam[]>([]);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  // False until the read has answered once, well or badly: an empty list before that is not "no exams".
  const [ready, setReady] = useState(false);
  const reload = useCallback(async () => {
    if (!writes || !enabled) return;
    setLoading(true);
    const next = await writes.loadExams(fromDay);
    setLoading(false);
    setReady(true);
    setFailed(next == null);
    if (next) setExams(next);
  }, [writes, enabled, fromDay]);
  useEffect(() => {
    void reload();
  }, [reload]);
  return { exams, ready, failed, loading, reload };
}

export function ExamList({ exams, onRemove }: { exams: readonly ChExam[]; onRemove: (e: ChExam) => void }) {
  const clock = useChClock();
  if (!exams.length) return null;
  return (
    <ul className="ch-ca-breaks" aria-label="Exams">
      {exams.map((e) => (
        <li key={e.id}>
          <span>
            {e.label || 'Exam'} · {shortDay(e.on)} <span className="ch-num">{timeRange(e.start, e.end, clock)}</span>
          </span>
          <IconButton data-ctl="CTL-P012-013" icon={Trash2} label={`Remove ${e.label || 'exam'} on ${shortDay(e.on)}`} size="sm" onClick={() => onRemove(e)} />
        </li>
      ))}
    </ul>
  );
}

/** Remove an exam, asked first (CH-12570). `onRemoved` runs once the row is gone. */
export function RemoveExamAsk({ exam, writes, onClose, onRemoved }: { exam: ChExam | null; writes: ChClassStatusWrites; onClose: () => void; onRemoved: () => Promise<void> }) {
  const remove = useAction('classes.removeExam', (id: string) => writes.removeExam(id), { done: '', failed: 'Couldn’t remove the exam', hint: 'It is still on your list. Try again.', code: 'CH-12076', destructive: true });
  return (
    <Modal
      head="large"
      open={!!exam}
      onClose={remove.pending ? () => {} : onClose}
      code="CH-12570"
      width={420}
      // The row and its key have gone by the time this closes.
      fallbackFocus={() => document.querySelector<HTMLElement>('dialog[open] [data-ctl="CTL-P012-012"]') ?? document.getElementById('ch-ca-panel-h')}
      title="Remove this exam?"
      description={exam ? `${exam.label || 'Exam'}, ${shortDay(exam.on)}.` : undefined}
      footer={
        <>
          <Button data-ctl="CTL-P012-004" variant="ghost" disabled={remove.pending} onClick={onClose}>
            Cancel
          </Button>
          <Button
            data-ctl="CTL-P012-005"
            variant="danger"
            busy={remove.pending}
            onClick={() => {
              if (!exam) return;
              void remove.run(exam.id).then(async (r) => {
                if (!r.success) return;
                onClose();
                await onRemoved();
              });
            }}
          >
            {remove.pending ? 'Removing…' : 'Remove'}
          </Button>
        </>
      }
    />
  );
}
