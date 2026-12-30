'use client';

import type { ChOwnWorkItem, ChPlanFollowUp } from '../data/practice-followup';
import { PlayerPractice } from '../screens/coachhelm/plan/player/PlayerPractice';
import { CoachPlanBar, type ChPlanStatus } from '../screens/practice/CoachPlanBar';
import { OwnWorkCheck } from '../screens/practice/OwnWorkCheck';
import { PlanFollowUp } from '../screens/practice/PlanFollowUp';

/**
 * `coachhelm-practice-followup?state=own | own-done | coach | coach-own | coach-none`:
 * RULES F3 (own-work completion) on synthetic data; nothing reaches a server.
 */
const OWN: ChOwnWorkItem[] = [
  { blockId: 'o1', line: 'Wedges 50 to 90 yards, 30 balls', done: true },
  { blockId: 'o2', line: 'Lag putts from 40 feet until 10 in a row finish inside 3 feet', done: false },
];
const FOLLOW: ChPlanFollowUp = {
  planId: 'preview',
  ownWork: { done: 6, of: 8, notDone: [{ name: 'Owen Hart', done: 1, of: 2, overdue: true }, { name: 'Maya Ortiz-Villanueva', done: 0, of: 1, overdue: true }] },
};
export function PreviewPracticeFollowUp({ state }: { state?: string }) {
  if (state?.startsWith('coach')) {
    const status: ChPlanStatus = { planId: 'preview', title: 'Thursday practice', version: 3, status: 'published', edited: false, seen: { names: ['Sofia', 'Maya', 'Lena', 'Eli', 'Jonah', 'Owen'], of: 8 } };
    const data = state === 'coach-none' ? { ...FOLLOW, ownWork: null } : FOLLOW;
    return (
      <main className="ch-page ch-prc-planpage" data-ch="practice-plan">
        <CoachPlanBar status={status} beside={<PlanFollowUp data={data} open={state === 'coach-own' ? 'own' : null} />} />
      </main>
    );
  }
  const own = state === 'own-done' ? OWN.map((o) => ({ ...o, done: true })) : OWN;
  return (
    <PlayerPractice
      everyone={null}
      ownWork={<OwnWorkCheck planId="preview" items={own} preview />}
      data={{
        context: 'Thursday',
        title: 'Thursday practice',
        when: '2:00 to 5:00 PM · Lakeside Golf Club',
        focus: 'Putts inside 6 feet and speed from long range.',
        group: { name: 'B', me: 'Jonah', mates: ['Eli', 'Owen'] },
        stops: [
          { time: '2:00', place: 'Range', line: 'Warm-up · everyone' },
          { time: '4:10', place: 'Range', line: 'Own work · Wedges 50 to 90 yards' },
        ],
        planHref: null,
      }}
    />
  );
}
