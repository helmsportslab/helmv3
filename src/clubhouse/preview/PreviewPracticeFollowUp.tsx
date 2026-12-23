'use client';

import type { ChMyMakeup, ChOwnWorkItem, ChPlanFollowUp } from '../data/practice-followup';
import { PlayerPractice } from '../screens/coachhelm/plan/player/PlayerPractice';
import { CoachPlanBar, type ChPlanStatus } from '../screens/practice/CoachPlanBar';
import { MakeupCards } from '../screens/practice/MakeupCard';
import { OwnWorkCheck } from '../screens/practice/OwnWorkCheck';
import { PlanFollowUp } from '../screens/practice/PlanFollowUp';
import { PlayerPracticeHome } from '../screens/practice/PlayerPracticeHome';

/**
 * `coachhelm-practice-followup?state=own | own-done | coach | coach-own | coach-none | makeup | home | home-done`:
 * RULES F3 (own-work completion) and F4 (make-ups) on synthetic data; nothing reaches a server.
 */
const OWN: ChOwnWorkItem[] = [
  { blockId: 'o1', line: 'Wedges 50 to 90 yards, 30 balls', done: true },
  { blockId: 'o2', line: 'Lag putts from 40 feet until 10 in a row finish inside 3 feet', done: false },
];
const TODAY = new Date().toISOString().slice(0, 10);
const FOLLOW: ChPlanFollowUp = {
  planId: 'preview',
  ownWork: { done: 6, of: 8, notDone: [{ name: 'Owen Hart', done: 1, of: 2, overdue: true }, { name: 'Maya Ortiz-Villanueva', done: 0, of: 1, overdue: true }] },
  makeups: [
    { id: 'm1', name: 'Eli Brooks', due: 'due Fri', state: 'open' },
    { id: 'm2', name: 'Lena Park', due: 'due Nov 28', state: 'done' },
    { id: 'm3', name: 'Sofia Reyes', due: 'due Nov 27', state: 'overdue' },
  ],
  players: ['Eli Brooks', 'Jonah Kim', 'Lena Park', 'Maya Ortiz-Villanueva', 'Owen Hart', 'Sofia Reyes'].map((name, i) => ({ id: `p${i}`, name })),
  today: TODAY,
  lastDue: TODAY,
};
const MAKEUPS: ChMyMakeup[] = [
  {
    id: 'mk1',
    title: 'Make-up · Thursday practice',
    due: 'due Fri',
    overdue: false,
    done: false,
    minutes: 70,
    stops: [
      { key: 'w', title: 'Warm-up', minutes: 15, place: 'Range', line: '' },
      { key: 's-1', title: 'Green, back', minutes: 20, place: '', line: 'Lag ladder, 20 to 40 ft' },
      { key: 's-2', title: 'Chipping green', minutes: 20, place: '', line: 'Up and down from 20 yards' },
      { key: 'o', title: 'Own work', minutes: 15, place: 'Range', line: 'Wedges 50 to 90 yards' },
    ],
  },
  { id: 'mk2', title: 'Make-up · Monday short game', due: 'due Nov 28', overdue: true, done: false, minutes: 45, stops: null },
];

export function PreviewPracticeFollowUp({ state }: { state?: string }) {
  if (state === 'home' || state === 'home-done') {
    const items = state === 'home-done' ? MAKEUPS.map((m, i) => (i === 0 ? { ...m, done: true } : m)) : MAKEUPS;
    return <PlayerPracticeHome data={{ next: null, week: [], upcoming: [], past: [] }} makeups={<MakeupCards items={items} preview />} />;
  }
  if (state?.startsWith('coach') || state === 'makeup') {
    const status: ChPlanStatus = { planId: 'preview', title: 'Thursday practice', version: 3, status: 'published', edited: false, seen: { names: ['Sofia', 'Maya', 'Lena', 'Eli', 'Jonah', 'Owen'], of: 8 } };
    const data = state === 'coach-none' ? { ...FOLLOW, ownWork: null, makeups: [] } : FOLLOW;
    return (
      <main className="ch-page ch-prc-planpage" data-ch="practice-plan">
        <CoachPlanBar status={status} beside={<PlanFollowUp data={data} preview open={state === 'coach-own' ? 'own' : state === 'makeup' ? 'makeup' : null} />} />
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
