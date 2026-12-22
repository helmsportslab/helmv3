import { describe, expect, it } from 'vitest';
import { stateFromDraft, toUpdateInput } from '../edit-model';
import type { ChTourEventDraft } from '../types';

/** Saving an edit used to send every round without its tee, which cleared the tee a coach had set. */
const ZONE = 'America/New_York';
const COURSES = [
  { id: 'pines', name: 'Demo Pines', tees: ['Blue'] },
  { id: 'dunes', name: 'Demo Dunes', tees: [] },
];

const draft: ChTourEventDraft = {
  name: 'Fall Invitational',
  host: '',
  startDate: '2026-11-05',
  endDate: '2026-11-06',
  resultsUrl: '',
  notes: '',
  format: { kind: '5c4', players: 5, counting: 4, holes: 18 } as ChTourEventDraft['format'],
  kind: 'regular',
  tiebreak: 'ties_stand',
  rounds: [
    { eventId: 'e1', date: '2026-11-05', courseId: 'pines', teeId: 'blue', startType: 'tee_times', firstTee: null },
    { eventId: 'e2', date: '2026-11-06', courseId: 'pines', teeId: 'white', startType: 'tee_times', firstTee: null },
  ],
  fieldSize: null,
  fieldTeams: [],
  line: null,
  adviceGivers: [],
  qualifierId: null,
  itineraryId: null,
  version: 3,
};
const open = () => stateFromDraft(draft, COURSES, ZONE);
const sent = (s: ReturnType<typeof open>) => toUpdateInput(s, ZONE).rounds!.map((r) => ({ id: r.id, courseId: r.courseId, teeId: r.teeId }));

describe('edit model: each round keeps its tee and its own identity', () => {
  it('opened and saved with no change sends the same tees', () => {
    expect(sent(open())).toEqual([
      { id: 'e1', courseId: 'pines', teeId: 'blue' },
      { id: 'e2', courseId: 'pines', teeId: 'white' },
    ]);
  });

  it('a new course clears the tees, or takes the one picked with it', () => {
    const s = open();
    expect(sent({ ...s, course: { id: 'dunes', label: 'Demo Dunes', teeId: null, teeLine: null } }).map((r) => r.teeId)).toEqual([null, null]);
    expect(sent({ ...s, course: { id: 'dunes', label: 'Demo Dunes', teeId: 'gold', teeLine: null } }).map((r) => r.teeId)).toEqual(['gold', 'gold']);
  });

  it('a round added in front doesn’t take the first round’s identity', () => {
    const s = open();
    const added = { ...s, rounds: [{ id: 'new', date: '2026-11-04', tee: null, startType: 'tee_times' as const }, ...s.rounds] };
    expect(sent(added)).toEqual([
      { id: undefined, courseId: 'pines', teeId: null },
      { id: 'e1', courseId: 'pines', teeId: 'blue' },
      { id: 'e2', courseId: 'pines', teeId: 'white' },
    ]);
  });
});
