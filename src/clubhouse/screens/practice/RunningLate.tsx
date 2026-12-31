'use client';

import { haptic } from '../../lib/haptics';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { publishPracticePlan } from '@/app/golf/actions/practice-publish';
import { savePracticePlan } from '@/app/golf/actions/practice-plans';
import { movePracticeStart } from '@/app/golf/actions/practice-schedule';
import { activeBody, withActiveLayout, type PlanBodyV2 } from '@/lib/coachhelm/v3/practice-plan/model';
import { formatClock } from '../../lib/dates';
import { chReport } from '../../lib/track';
import { useChClock } from '../../lib/use-clock';
import { Button } from '../../ui/Button';
import { Modal } from '../../ui/Modal';
import { Segmented } from '../../ui/Segmented';
import { Switch } from '../../ui/Switch';
import { useToast } from '../../ui/Toast';
import { lateBody, lateKey, latePreview, LATE_STEPS, minutesInto, startPreview, startSteps, stepLabel } from './run-late';
import '../../styles/practice-late.css';

/**
 * Running late (PRAC-2, owner pick A, 3 Dec 2026): Run's one sheet for moving practice. During practice it moves the rest by
 * growing or shrinking the block under way; before practice it moves the start, so Warm-up keeps its length (the owner's "Move
 * the start", the tab scout's held bug). A segment picks the step (−5, +5, +10, +15, the selection haptic), the sheet shows each
 * block's new time beside the old and the end in words, with the overrun as a warning that never blocks (R10), Tell players (off
 * by default, R11), and one key that says what really moves. One save and one publish for the rest (`savePracticePlan`, then
 * `publishPracticePlan`); one calendar write for the start (`movePracticeStart`, which tells players only when asked).
 */
export function RunningLate({
  open,
  onClose,
  mode,
  planId,
  title,
  version,
  body,
  draft,
  variant,
  start,
  index,
  eventEnd,
  zone,
  now,
}: {
  open: boolean;
  onClose: () => void;
  mode: 'rest' | 'start';
  planId: string;
  title: string;
  version: number;
  /** The live version: what players have and what the times are read from (R13). */
  body: PlanBodyV2;
  /** The stored draft: what a shift saves (with no edits pending it is the same plan, and only it keeps Own work lines). */
  draft?: PlanBodyV2;
  /** The draft's layout that is on: the shift moves that one and leaves the other as it is. */
  variant?: 'main' | 'rain';
  start: Date;
  /** The block under way when the sheet opened: a confirm a minute later moves that block. */
  index: number;
  /** The practice's calendar end, for the overrun warning; null when it has none. */
  eventEnd: Date | null;
  zone: string;
  now: number;
}) {
  const router = useRouter();
  const toast = useToast();
  const steps = mode === 'start' ? startSteps(start, now) : [...LATE_STEPS];
  const [chosen, setBy] = useState<number>(5);
  const by = steps.includes(chosen as (typeof LATE_STEPS)[number]) ? chosen : (steps.find((s) => s > 0) ?? steps[0] ?? 5);
  const [tell, setTell] = useState(false);
  const [busy, setBusy] = useState(false);
  const reads = useChClock();
  const clock = (d: Date) => formatClock(d, zone, reads);
  const bare = (d: Date) => clock(d).replace(/\s?[AP]M$/, '');
  const into = minutesInto(body, start, index, now);
  const preview = mode === 'start' ? startPreview(body, start, by) : latePreview(body, start, index, by, eventEnd, into);
  const newStart = preview.rows[0] ? clock(preview.rows[0].at) : undefined;
  const key = lateKey(mode, preview.moved, newStart);

  const close = () => {
    if (!busy) onClose();
  };
  const failed = (t: Parameters<typeof toast>[0]) => {
    haptic('error');
    toast(t);
  };
  const moveRest = async () => {
    const moved = lateBody(draft ? activeBody(draft, variant) : body, index, by, into);
    const next = draft ? withActiveLayout(draft, variant, moved) : moved;
    const saved = await savePracticePlan({ planId, expectedVersion: version, title, step: 'blocks', body: next }).catch((err: unknown) => {
      chReport(err, { surface: 'practice.run', action: 'practice.moveBlocks', severity: 'high' });
      return { success: false as const, error: 'That didn’t move.' };
    });
    if (!saved.success) return failed({ tone: 'error', title: saved.error ?? 'That didn’t move.' });
    const published = await publishPracticePlan({ planId, expectedVersion: saved.version, notify: tell ? 'now' : 'none' }).catch((err: unknown) => {
      chReport(err, { surface: 'practice.run', action: 'practice.republish', severity: 'high' });
      return { success: false as const, error: 'Saved, but players still see the old times.' };
    });
    if (!published.success) {
      failed({ tone: 'error', title: published.error ?? 'Saved, but players still see the old times.' });
      // The plan moved on by the save, so this sheet's version and times are old: a second press would be refused as another
      // coach's edit. It closes, and the page re-reads and says the edits aren't published.
      onClose();
      router.refresh();
      return;
    }
    haptic('success');
    onClose();
    router.refresh();
  };
  const moveStart = async () => {
    const r = await movePracticeStart({ planId, by, from: start.toISOString(), notify: tell }).catch((err: unknown) => {
      chReport(err, { surface: 'practice.run', action: 'practice.moveStart', severity: 'high' });
      return { success: false as const, error: 'Couldn’t move the start. Nothing changed.', code: 'CH-17021' };
    });
    if (!r.success) return failed({ tone: 'error', code: 'CH-17021', title: r.error });
    haptic('success');
    onClose();
    router.refresh();
  };
  const go = async () => {
    if (busy || preview.moved === 0) return;
    haptic('press');
    setBusy(true);
    try {
      await (mode === 'start' ? moveStart() : moveRest());
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={close}
      title={mode === 'start' ? 'Move the start' : 'Running late'}
      description={<span className="ch-num">Now {clock(new Date(now))}</span>}
      width={440}
      className="ch-prl-sheet"
      footer={
        <>
          <Button data-ctl="CTL-P017-037" variant="ghost" onClick={close}>
            Cancel
          </Button>
          <Button data-ctl="CTL-P017-038" variant="primary" busy={busy} disabled={preview.moved === 0} onClick={() => void go()}>
            {key}
          </Button>
        </>
      }
    >
      <div className="ch-prl" data-ch="run-late" data-mode={mode}>
        {steps.length > 0 ? (
          <Segmented<string>
            label={mode === 'start' ? 'Move the start by' : 'Move the rest by'}
            block
            value={String(by)}
            options={steps.map((s) => ({ value: String(s), label: stepLabel(s) }))}
            onChange={(v) => setBy(Number(v))}
          />
        ) : (
          <p className="ch-prl-note">The start is too close to move earlier.</p>
        )}
        <ol className="ch-prl-rows" aria-label={mode === 'start' ? 'The plan at its new start' : 'The rest of practice at its new times'}>
          {preview.rows.map((r) =>
            r.current ? (
              <li key={r.id} className="is-current">
                <span className="ch-num ch-prl-rows__t" aria-hidden="true" />
                <b>{r.title}</b>
                <span className="ch-num ch-prl-rows__was">{r.current.end.getTime() === r.current.wasEnd.getTime() ? `ends ${bare(r.current.end)}` : `ends ${bare(r.current.end)}, was ${bare(r.current.wasEnd)}`}</span>
              </li>
            ) : (
              <li key={r.id}>
                <span className="ch-num ch-prl-rows__t">{bare(r.at)}</span>
                <b>{r.title}</b>
                <span className="ch-num ch-prl-rows__was">{r.at.getTime() === r.was.getTime() ? '' : `was ${bare(r.was)}`}</span>
              </li>
            ),
          )}
        </ol>
        <p className="ch-num ch-prl-end">
          {preview.moved === 0
            ? `Ends ${clock(preview.end)}. ${by < 0 ? 'The block is as short as it goes.' : 'Nothing moves.'}`
            : `Ends ${clock(preview.end)}, was ${clock(preview.wasEnd)}`}
        </p>
        {preview.over != null && (
          <p className="ch-num ch-prl-warn" role="note" data-ch="run-late-over">
            Ends {clock(preview.end)}, {preview.over} min past the practice. Extend the practice in Calendar if you need to.
          </p>
        )}
        <Switch label="Tell players" checked={tell} onChange={setTell} />
      </div>
    </Modal>
  );
}
