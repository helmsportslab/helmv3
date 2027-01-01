import { describe, expect, it } from 'vitest';
import { REMINDER_WINDOW_MARGIN_MS } from '@/lib/golf/event-reminder-settings';
import { coachData, COACH_FACTS, playerData } from '../../../preview/fixtures-settings';
import { coverage, inboxFrom, reminderTimes, roundsInside, roundsNeeded, schoolYear, setUpItems, type ChRoundsFact, type ChSettingsFacts } from '../facts';
import { reachWords, sectionNow, sinceWords, spanWords } from '../widgets';

const fact: ChRoundsFact = {
  engineMin: 4,
  runsOn: null,
  players: [
    { id: 'a', name: 'Ann', days: [1, 5, 20, 40] },
    { id: 'b', name: 'Bea', days: [2, 30, 90, 91, 200] },
    { id: 'c', name: 'Cal', days: [] },
  ],
};

describe('whose rounds CoachHelm can find patterns in', () => {
  it('never waits for fewer rounds than the engine does, whatever Minimum rounds says', () => {
    expect(roundsNeeded(1, 4)).toBe(4);
    expect(roundsNeeded(9, 4)).toBe(9);
  });

  it('counts a round played on the first day of the lookback, and none before it', () => {
    expect(roundsInside(fact.players[1]!, 90)).toBe(3);
    expect(roundsInside(fact.players[1]!, 91)).toBe(4);
  });

  it('names the closest player still short, and how many rounds they need', () => {
    const c = coverage(fact, 3, 90);
    expect(c).toMatchObject({ need: 4, ready: 1, closest: { id: 'b', rounds: 3, more: 1 } });
    expect(c.players.map((p) => p.id)).toEqual(['a', 'b', 'c']);
  });

  it('counts with the coach CoachHelm runs on, whatever this coach sets', () => {
    const c = coverage({ ...fact, runsOn: { name: 'Maya', minRounds: 5, lookbackDays: 365 } }, 1, 30);
    expect(c).toMatchObject({ need: 5, lookbackDays: 365, ready: 1, closest: { id: 'a', more: 1 } });
  });

  it('has no closest player once everyone is there', () => {
    expect(coverage({ engineMin: 4, runsOn: null, players: [fact.players[0]!] }, 3, 90).closest).toBeNull();
  });
});

describe('reminder times', () => {
  it('are the hourly job’s own: its first run inside the lead and the margin', () => {
    const iso = (start: string, lateMinutes: number) => new Date(reminderTimes(start, { earlyHours: 24, lateMinutes }).final).toISOString();
    expect(iso('2027-01-05T20:30:00Z', 60)).toBe('2027-01-05T20:00:00.000Z');
    expect(iso('2027-01-05T20:10:00Z', 60)).toBe('2027-01-05T19:00:00.000Z');
    expect(iso('2027-01-05T20:00:00Z', 60)).toBe('2027-01-05T19:00:00.000Z');
  });

  it('match the run the job would send on, for every start minute', () => {
    for (let m = 0; m < 60; m += 1) {
      const start = Date.parse('2027-01-05T20:00:00Z') + m * 60_000;
      const sends = (now: number) => start - now <= 90 * 60_000 + REMINDER_WINDOW_MARGIN_MS;
      let run = start - 5 * 3_600_000 - m * 60_000;
      while (!sends(run)) run += 3_600_000;
      expect(reminderTimes(new Date(start).toISOString(), { earlyHours: 24, lateMinutes: 90 }).final).toBe(run);
    }
  });

  it('says a wait in words', () => {
    expect(spanWords(90 * 60_000)).toBe('90 minutes');
    expect(spanWords(22.5 * 3_600_000)).toBe('22 h 30 min');
    expect(spanWords(52 * 3_600_000)).toBe('2 days 4 hours');
  });
});

describe('the team set-up list', () => {
  it('sends each unfinished item to the card that settles it', () => {
    const d = coachData();
    const items = setUpItems({ ...d, reminders: { value: { enabled: false, earlyHours: 24, lateMinutes: 60 }, error: false }, facts: { ...COACH_FACTS, roster: { value: { players: 0, latest: null }, error: false } } })!;
    expect(items.filter((i) => !i.done).map((i) => [i.id, i.state, i.to])).toEqual([
      ['players', 'Share the code', { card: 'set-invite' }],
      ['reminders', 'Off', { card: 'set-reminders' }],
      ['course', 'Not set', { card: 'set-course' }],
    ]);
  });

  it('names the school details that are missing', () => {
    const d = coachData();
    const team = (d.team as { value: { id: string; name: string; season: string; org: Record<string, string> } }).value;
    const school = (org: Record<string, string>) => setUpItems({ ...d, team: { value: { ...team, org: { ...team.org, ...org } }, error: false } } as never)!.find((i) => i.id === 'school')!.state;
    expect(school({ city: ' ' })).toBe('Add city');
    expect(school({ city: '', state: '' })).toBe('Add city and state');
    expect(school({ city: '', state: '', division: '' })).toBe('Add 3 details');
  });

  it('leaves an assistant only what an assistant can settle, and a team with no school on record no school to fill in', () => {
    const d = coachData();
    const ch = (d.coachhelm as { value: { team: object } }).value;
    const team = (d.team as { value: { org: object } }).value;
    const ids = (over: object) => setUpItems({ ...d, ...over } as never)!.map((i) => i.id);
    const off = { value: { ...ch, team: { ...ch.team, enabled: false, isHeadCoach: false } }, error: false };
    expect(ids({ coachhelm: off, team: { value: { ...team, org: { ...team.org, city: '' } }, error: false } })).toEqual(['players', 'reminders', 'term', 'course']);
    expect(ids({ team: { value: { ...team, org: null }, error: false } })).not.toContain('school');
    expect(setUpItems({ ...d, coachhelm: { value: { ...ch, teamFailed: true }, error: false } } as never)).toBeNull();
  });

  it('is not drawn while any part of it is unknown', () => {
    expect(setUpItems({ ...coachData(), facts: { ...COACH_FACTS, setUp: { value: null, error: true } } })).toBeNull();
    expect(setUpItems({ ...coachData(), reminders: { value: null, error: true } })).toBeNull();
  });
});

describe('what reached you', () => {
  const now = Date.parse('2027-01-05T12:00:00Z');
  const at = (days: number) => new Date(now - days * 86_400_000).toISOString();

  it('puts each notice in its week, this week last, and leaves out anything older than four weeks', () => {
    const f = inboxFrom([{ notification_type: 'event_reminder', created_at: at(0) }, { notification_type: 'event_reminder', created_at: at(6.9) }, { notification_type: 'event_reminder', created_at: at(7.1) }, { notification_type: 'event_reminder', created_at: at(28.1) }, { notification_type: 'event_reminder', created_at: null }], now);
    expect(f.total).toBe(3);
    expect(f.kinds).toEqual([{ id: 'events', weeks: [0, 0, 1, 2] }]);
  });

  it('says how a kind reaches this person now, by the switches on the page', () => {
    const d = coachData();
    const set = (over: object) => ({ ...d, delivery: { value: { ...(d.delivery as { value: object }).value, ...over }, error: false } }) as typeof d;
    expect(reachWords('messages', set({ email_messages: true, push_messages: true, quiet_mode: false }))).toBe('Email and push, and the bell');
    expect(reachWords('messages', { ...set({ email_messages: true, push_messages: true, quiet_mode: false }), emailPaused: true })).toBe('Push, and the bell');
    expect(reachWords('events', d)).toBe('The bell only');
  });

  it('push is not promised while no phone is set up', () => {
    const d = playerData(true);
    const facts = { ...d.facts!, phones: { value: [], error: false as const } };
    expect(reachWords('coachhelm', { ...d, facts })).toBe('Email, and the bell');
  });

  it('a player’s CoachHelm updates follow both quiet modes as the sender does', () => {
    const d = playerData(true);
    const routing = (d.playerRouting as { value: object }).value;
    expect(reachWords('coachhelm', d)).toBe('Email and push, and the bell');
    expect(reachWords('coachhelm', { ...d, playerRouting: { value: { ...routing, quiet: true }, error: false } } as never)).toBe('Quiet mode: reviews and your coach’s goals only');
    const hushed = { value: { ...(d.delivery as { value: object }).value, quiet_mode: true }, error: false };
    expect(reachWords('coachhelm', { ...d, delivery: hushed } as never)).toBe('The bell only');
  });
});

describe('the section bar says what each section holds', () => {
  it('falls back to null where a read failed, never a guess', () => {
    const d = coachData();
    expect(sectionNow('team', d)).toBe('9 players');
    expect(sectionNow('coachhelm', d)).toBe('On');
    expect(sectionNow('coachhelm', { ...d, coachhelm: { value: null, error: true } })).toBeNull();
    expect(sectionNow('notifications', { ...d, delivery: { value: null, error: true } })).toBeNull();
    expect(sectionNow('team', { ...d, facts: { ...(d.facts as ChSettingsFacts), roster: { value: null, error: true } } })).toBe('Varsity');
  });
});

describe('dates', () => {
  it('counts days on the team’s calendar, not in hours', () => {
    const now = Date.parse('2027-01-05T05:30:00Z'); // half past midnight in New York
    expect(sinceWords('2027-01-05T04:30:00Z', now, 'America/New_York')).toBe('Yesterday');
    expect(sinceWords('2027-01-05T04:30:00Z', now, 'UTC')).toBe('Today');
    expect(sinceWords('2026-12-20T12:00:00Z', now, 'UTC')).toBe('Dec 20, 2026');
  });

  it('the golf year runs August to July', () => {
    expect(schoolYear('2027-07-31').label).toBe('2026–27');
    expect(schoolYear('2027-08-01').label).toBe('2027–28');
    const y = schoolYear('2027-01-05');
    expect(y.at('2026-08-01')).toBe(0);
    expect(y.at('2027-07-31', true)).toBe(1);
    expect(y.inside('2026-07-01', '2026-07-31')).toBe(false);
    expect(y.months[0]!.label).toBe('Aug');
  });
});
