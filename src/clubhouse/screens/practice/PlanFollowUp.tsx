'use client';

import { useState } from 'react';
import type { ChPlanFollowUp } from '../../data/practice-followup';
import { Avatar } from '../../ui/Avatar';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { Modal } from '../../ui/Modal';
import '../../styles/practice-followup.css';

/** RULES F3 on a coach's published plan, beside Seen by: "Own work 6 of 8 done", which opens who isn't done. */
export function PlanFollowUp({ data, open: openAt = null }: { data: ChPlanFollowUp; open?: 'own' | null }) {
  const [own, setOwn] = useState(openAt === 'own');
  if (!data.ownWork) return null;
  return (
    <>
      <Button data-ctl="CTL-P017-111" variant="ghost" size="sm" className="ch-num" onClick={() => setOwn(true)}>
        Own work {data.ownWork.done} of {data.ownWork.of} done
      </Button>
      <Modal open={own} onClose={() => setOwn(false)} title="Own work" description={data.ownWork.notDone.length ? 'Not done yet' : 'Everyone has done their own work.'} width={420} detent={0.62}>
        <ul className="ch-prc-fu__list">
          {data.ownWork.notDone.map((p) => (
            <li key={p.name}>
              <span className="ch-prw-who">
                <Avatar name={p.name} size="xs" />
                <span>{p.name}</span>
              </span>
              <span className="ch-num ch-prc-fu__m">{p.done ? `${p.done} of ${p.of}` : ''}</span>
              <Badge tone={p.overdue ? 'warning' : 'neutral'}>{p.overdue ? 'Overdue' : 'Not done'}</Badge>
            </li>
          ))}
        </ul>
      </Modal>
    </>
  );
}
