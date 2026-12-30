import { beforeEach, describe, expect, it, vi } from 'vitest';

// CAL-C09: the invite check for dates the calendar has not loaded.

const session = vi.fn();
const team = vi.fn();
const load = vi.fn();
vi.mock('@/lib/auth/session', () => ({ getGolfSessionProfile: () => session() }));
vi.mock('../../routes/team', () => ({ resolveClubhouseTeam: () => team() }));
vi.mock('../calendar', () => ({ loadCalendar: (i: unknown) => load(i) }));
vi.mock('../../lib/track-server', () => ({ chLogServer: vi.fn() }));

import { checkFreeDates } from '../free-dates';
import { addDays } from '../../screens/calendar/model';

const P1 = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const cls = { id: 'c', type: 'class', owner: P1, title: 'HIST 201', date: '2027-02-02', start: 15, end: 16, allDay: false, people: [], rsvp: {} };
const good = (i: { date: string }) => ({ events: [cls], people: [{ id: P1, name: 'Eli Navarro' }], classTerms: { [P1]: [null] }, range: { from: addDays(i.date, -42), to: addDays(i.date, 60) }, eventsError: false, settingsError: false, classesError: false });

beforeEach(() => {
  vi.clearAllMocks();
  session.mockResolvedValue({ user: {} });
  team.mockResolvedValue({ role: 'coach', teamId: 'team-1', coachId: 'coach-1' });
  load.mockImplementation(async (i) => good(i));
});

describe('checkFreeDates', () => {
  it('answers each date with the calendar’s own rules, on the team from the session', async () => {
    const out = await checkFreeDates({ invited: [P1], dates: ['2027-01-26', '2027-02-02'], win: [15, 16] });
    expect(out.map((c) => [c.date, c.busy])).toEqual([['2027-01-26', []], ['2027-02-02', [P1]]]);
    expect(load).toHaveBeenCalledTimes(1);
    expect(load.mock.calls[0]![0]).toMatchObject({ role: 'coach', teamId: 'team-1', coachId: 'coach-1' });
  });

  it('reads on for dates past the first window', async () => {
    const out = await checkFreeDates({ invited: [P1], dates: ['2027-01-26', '2027-06-22'], win: [15, 16] });
    expect(out.map((c) => c.date)).toEqual(['2027-01-26', '2027-06-22']);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('never answers for a player who isn’t on the team', async () => {
    team.mockResolvedValue({ role: 'coach', teamId: 'team-1', coachId: 'coach-1' });
    const [c] = await checkFreeDates({ invited: [OTHER], dates: ['2027-02-02'], win: [15, 16] });
    expect([c!.busy, c!.away, c!.unscheduled]).toEqual([[], [], []]);
  });

  it('leaves a date out when the roster didn’t load, rather than calling everyone free', async () => {
    load.mockImplementation(async (i) => ({ ...good(i), people: [], membersError: true }));
    expect(await checkFreeDates({ invited: [P1], dates: ['2027-02-02'], win: [15, 16] })).toEqual([]);
  });

  it('leaves a date out when its reads failed, or for anyone who isn’t a coach', async () => {
    load.mockImplementation(async (i) => ({ ...good(i), classesError: true }));
    expect(await checkFreeDates({ invited: [P1], dates: ['2027-02-02'], win: [15, 16] })).toEqual([]);
    team.mockResolvedValue({ role: 'player', teamId: 'team-1' });
    load.mockClear();
    expect(await checkFreeDates({ invited: [P1], dates: ['2027-02-02'], win: [15, 16] })).toEqual([]);
    expect(load).not.toHaveBeenCalled();
  });
});
