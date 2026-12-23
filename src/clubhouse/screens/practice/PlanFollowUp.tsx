'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { createPracticeMakeup } from '@/app/golf/actions/practice-makeups';
import type { ChPlanFollowUp } from '../../data/practice-followup';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { DateField } from '../../ui/DateField';
import { Field } from '../../ui/Field';
import { Modal } from '../../ui/Modal';
import { InlineNotice } from '../../ui/Notices';
import { Select } from '../../ui/Select';
import { useToast } from '../../ui/Toast';
import { haptic } from '../../lib/haptics';
import { chReport } from '../../lib/track';
import { PracticeSheet } from './PracticeSheet';
import '../../styles/practice-followup.css';

const STATE = { done: { word: 'Done', tone: 'positive' }, overdue: { word: 'Overdue', tone: 'warning' }, open: { word: 'Not done', tone: 'neutral' } } as const;

/**
 * RULES F3 and F4 on a coach's published plan, beside Seen by: "Own work 6 of 8 done", which opens who isn't done; and
 * Make-ups, which lists the make-ups made from this plan (done or not) and makes a new one for a player who missed it.
 */
export function PlanFollowUp({ data, preview = false, open: openAt = null }: { data: ChPlanFollowUp; preview?: boolean; open?: 'own' | 'makeup' | null }) {
  const router = useRouter();
  const toast = useToast();
  const [own, setOwn] = useState(openAt === 'own');
  const [sheet, setSheet] = useState(openAt === 'makeup');
  const [player, setPlayer] = useState('');
  const [due, setDue] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const picked = data.players.find((p) => p.id === player);
  const doneCount = data.makeups.filter((m) => m.state === 'done').length;
  const send = async () => {
    if (!picked || picked.sent) return;
    if (!due) return setNote('Pick a due date.');
    if (preview) return setSheet(false);
    setBusy(true);
    setNote(null);
    const r = await createPracticeMakeup({ sourcePlanId: data.planId, playerId: player, dueOn: due }).catch((err: unknown) => {
      chReport(err, { surface: 'practice.plan', action: 'practice.makeup', severity: 'high' });
      return { success: false as const, error: 'Couldn’t create the make-up. Nothing was sent.' };
    });
    setBusy(false);
    if (!r.success) {
      haptic('error');
      return setNote(r.error ?? 'Couldn’t create the make-up. Nothing was sent.');
    }
    haptic('success');
    setSheet(false);
    setDue('');
    setPlayer('');
    toast({ title: `Make-up sent to ${picked.name.split(' ')[0]}` });
    router.refresh();
  };
  return (
    <>
      {data.ownWork && (
        <Button data-ctl="CTL-P017-111" variant="ghost" size="sm" className="ch-num" onClick={() => setOwn(true)}>
          Own work {data.ownWork.done} of {data.ownWork.of} done
        </Button>
      )}
      <Button data-ctl="CTL-P017-112" variant="ghost" size="sm" className="ch-num" onClick={() => setSheet(true)}>
        {data.makeupsError ? 'Make-ups' : data.makeups.length ? `Make-ups ${doneCount} of ${data.makeups.length} done` : 'Make-up'}
      </Button>
      <Modal open={own} onClose={() => setOwn(false)} title="Own work" description={data.ownWork && data.ownWork.notDone.length ? 'Not done yet' : 'Everyone has done their own work.'} width={420} detent={0.62}>
        <ul className="ch-prc-fu__list">
          {(data.ownWork?.notDone ?? []).map((p) => (
            <li key={p.name}>
              <span>{p.name}</span>
              <span className="ch-num ch-prc-fu__m">{p.done ? `${p.done} of ${p.of}` : ''}</span>
              <Badge tone={p.overdue ? 'warning' : 'neutral'}>{p.overdue ? 'Overdue' : 'Not done'}</Badge>
            </li>
          ))}
        </ul>
      </Modal>
      <PracticeSheet open={sheet} onClose={() => setSheet(false)} title="Make-ups" actionLabel="Send make-up" onAction={() => void send()} busy={busy} actionDisabled={!picked || picked.sent} note={picked?.sent ? `${picked.name.split(' ')[0]} already has a make-up from this plan.` : note}>
        {/* CH-17216: a failed read is never "no make-ups"; a new one can still be sent. */}
        {data.makeupsError && (
          <InlineNotice code="CH-17216" title="The make-ups from this plan didn’t load" body="You can still send one. Try again to see the others." onRetry={() => router.refresh()} />
        )}
        {data.makeups.length > 0 && (
          <ul className="ch-prc-fu__list" aria-label="Make-ups from this plan">
            {data.makeups.map((m) => (
              <li key={m.id}>
                <span>{m.name}</span>
                <span className="ch-prc-fu__m">{m.due}</span>
                <Badge tone={STATE[m.state].tone}>{STATE[m.state].word}</Badge>
              </li>
            ))}
          </ul>
        )}
        <p className="ch-prc-fu__lead">A make-up is this plan’s blocks for one player who missed it. They’re told when you send it.</p>
        <Field label="Player">{(c) => <Select id={c.id} describedBy={c['aria-describedby']} value={player} options={[{ value: '', label: 'Pick a player' }, ...data.players.map((p) => ({ value: p.id, label: p.absent ? `${p.name} · absent` : p.name }))]} onChange={setPlayer} />}</Field>
        <Field label="Due">{(c) => <DateField id={c.id} label="Due" value={due} onChange={setDue} min={data.today} max={data.lastDue} today={data.today} />}</Field>
      </PracticeSheet>
    </>
  );
}
