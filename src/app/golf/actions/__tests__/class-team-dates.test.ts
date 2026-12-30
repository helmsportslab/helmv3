import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * CAL-C04 (classes-02): a class follows the team's own term dates and breaks. The calendar was written from fixed term
 * windows, so classes showed in a break week and after the last day of classes, and saving a term or a break changed
 * nothing. A small in-memory database stands in for both clients, so the rows left on the calendar are the assertion.
 */
type Row = Record<string, unknown>;
const { db } = vi.hoisted(() => ({ db: { tables: {} as Record<string, Row[]>, fail: {} as Record<string, { code?: string; message: string }>, seq: 0, refuseBackwards: false } }));

function client() {
  const from = (table: string) => {
    const tests: Array<(r: Row) => boolean> = [];
    let verb: 'select' | 'insert' | 'update' | 'delete' = 'select';
    let payload: Row[] = [];
    let range: [number, number] | null = null;
    const rows = () => (db.tables[table] ??= []);
    const run = () => {
      const refused = db.fail[`${verb}:${table}`];
      if (refused) return { data: null, error: refused };
      if (verb === 'insert') {
        if (db.refuseBackwards && payload.some((r) => Date.parse(String(r.end_time)) < Date.parse(String(r.start_time)))) return { data: null, error: { code: '23514', message: 'violates check constraint golf_events_end_after_start' } };
        const made = payload.map((r) => ({ id: `new-${++db.seq}`, ...r }));
        rows().push(...made);
        return { data: made, error: null };
      }
      const hit = rows().filter((r) => tests.every((t) => t(r)));
      if (verb === 'update') hit.forEach((r) => Object.assign(r, payload[0]));
      if (verb === 'delete') db.tables[table] = rows().filter((r) => !hit.includes(r));
      return { data: range ? hit.slice(range[0], range[1] + 1) : hit, error: null };
    };
    const one = async () => {
      const r = run();
      return { data: (r.data as Row[] | null)?.[0] ?? null, error: r.error };
    };
    const q: Record<string, unknown> = {
      select: () => q,
      insert: (r: Row | Row[]) => ((verb = 'insert'), (payload = Array.isArray(r) ? r : [r]), q),
      update: (r: Row) => ((verb = 'update'), (payload = [r]), q),
      delete: () => ((verb = 'delete'), q),
      eq: (c: string, v: unknown) => (tests.push((r) => r[c] === v), q),
      is: (c: string, v: unknown) => (tests.push((r) => (r[c] ?? null) === v), q),
      in: (c: string, v: unknown[]) => (tests.push((r) => v.includes(r[c])), q),
      gte: (c: string, v: string) => (tests.push((r) => (c.endsWith('_time') ? Date.parse(String(r[c])) >= Date.parse(v) : String(r[c]) >= v)), q),
      like: (c: string, v: string) => (tests.push((r) => String(r[c] ?? '').includes(v.replace(/%/g, ''))), q),
      order: () => q,
      limit: () => q,
      range: (a: number, b: number) => ((range = [a, b]), q),
      single: one,
      maybeSingle: one,
      then: (ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) => Promise.resolve(run()).then(ok, bad),
    };
    return q;
  };
  return { from, auth: { getUser: async () => ({ data: { user: { id: 'user-1' } }, error: null }) } };
}

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn(async () => client()) }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn(() => client()) }));
vi.mock('@/lib/admin/observed-action', () => ({ withAdminObserved: (_n: string, _o: unknown, fn: unknown) => fn }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(async () => {}), logServerEvent: vi.fn() }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), updateTag: vi.fn(), revalidateTag: vi.fn() }));

import { syncClassToCalendar } from '../calendar-sync';
import { addTeamBreak, removeTeamBreak, saveTeamTerm } from '../class-status';
import { rebuildTeamClassMeetings } from '@/lib/golf/class-calendar-rebuild';

const TEAM = '00000000-0000-4000-8000-0000000000a1';
const OTHER = '00000000-0000-4000-8000-0000000000b2';
const NY = 'America/New_York';
const FALL = { id: 't1', team_id: TEAM, label: 'Fall 2026', classes_start: '2026-08-17', classes_end: '2026-12-04', exams_end: '2026-12-11', time_zone: NY };
const BREAK = { id: 'b1', team_id: TEAM, player_id: null, class_id: null, kind: 'off', starts_on: '2026-11-23', ends_on: '2026-11-27', label: 'Break' };
const CLASS = { id: 'c1', player_id: 'p1', team_id: TEAM, class_name: 'BIO 101 - Biology', days: ['M', 'W'], start_time: '09:00:00', end_time: '09:50:00', semester: 'Fall 2026' };

const form = (over: Row = {}) => ({
  course_code: 'BIO 101', course_name: 'Biology', instructor: '', days: ['M', 'W'], start_time: '09:00', end_time: '09:50', location: '', building: '', room: '',
  credits: null, semester: 'Fall 2026', color: '#16A34A', notes: '', timezone: NY, timezoneOffset: 300, ...over,
});
const dayOf = (iso: unknown) => new Intl.DateTimeFormat('en-CA', { timeZone: NY }).format(new Date(String(iso)));
const timeOf = (iso: unknown) => new Intl.DateTimeFormat('en-GB', { timeZone: NY, hour: '2-digit', minute: '2-digit' }).format(new Date(String(iso)));
const days = (id = 'c1') => (db.tables.golf_events ?? []).filter((r) => String(r.description).includes(`[class:${id}]`)).map((r) => dayOf(r.start_time)).sort();
const sync = (over: Row = {}) => syncClassToCalendar(form(over) as never, 'c1', 'p1', TEAM);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-14T15:00:00Z'));
  db.fail = {};
  db.seq = 0;
  db.refuseBackwards = false;
  db.tables = {
    golf_players: [{ id: 'p1', user_id: 'user-1' }],
    golf_team_members: [{ player_id: 'p1', team_id: TEAM, status: 'active' }],
    golf_player_classes: [{ ...CLASS }],
    golf_team_terms: [{ ...FALL }],
    golf_class_exceptions: [{ ...BREAK }],
    golf_team_settings: [],
    golf_events: [],
  };
});

describe('a class put on the calendar follows the team’s term and breaks (classes-02)', () => {
  it('starts and ends with the team’s classes and skips the break week', async () => {
    expect((await sync()).success).toBe(true);
    const on = days();
    expect(on[0]).toBe('2026-08-17');
    expect(on[on.length - 1]).toBe('2026-12-02');
    expect(on.filter((d) => d >= '2026-11-23' && d <= '2026-11-27')).toEqual([]);
    expect(on).toContain('2026-11-18');
    expect(on).toContain('2026-11-30');
  });

  it('keeps the usual window when the team has saved no term, or the tables are not there', async () => {
    db.tables.golf_team_terms = [];
    db.tables.golf_class_exceptions = [];
    await sync();
    const usual = days();
    expect(usual[usual.length - 1]).toBe('2026-12-14');
    db.tables.golf_events = [];
    db.fail = { 'select:golf_team_terms': { code: '42P01', message: 'no table' }, 'select:golf_class_exceptions': { code: 'PGRST205', message: 'no table' } };
    expect((await sync()).success).toBe(true);
    expect(days()).toEqual(usual);
  });

  it('changes nothing when the team’s dates can’t be read, rather than guess and put holidays back', async () => {
    await sync();
    const before = days();
    db.fail = { 'select:golf_team_terms': { code: '57014', message: 'timeout' } };
    expect((await sync()).success).toBe(false);
    expect(days()).toEqual(before);
  });

  it('uses the term the coach named differently, and never another term', async () => {
    db.tables.golf_team_terms = [{ ...FALL, label: 'Autumn semester' }, { ...FALL, id: 't2', label: 'Spring 2027', classes_start: '2027-01-11', classes_end: '2027-04-30' }];
    await sync();
    expect(days().at(-1)).toBe('2026-12-02');
  });

  it('a class imported mid-term starts from the day asked for, inside the team’s dates', async () => {
    await sync({ semesterStartDate: '2026-10-19' });
    expect(days()[0]).toBe('2026-10-19');
    expect(days().at(-1)).toBe('2026-12-02');
  });
});

describe('a change of time once the term has begun (CAL-C77, classes-23)', () => {
  const times = () => Object.fromEntries(db.tables.golf_events!.map((r) => [dayOf(r.start_time), timeOf(r.start_time)]));

  it('from a day on, the meetings before it keep the time they were held at', async () => {
    await sync({ start_time: '10:00', end_time: '10:50' });
    const before = times();
    expect((await sync({ start_time: '11:00', end_time: '11:50', keepBefore: '2026-10-15' })).success).toBe(true);
    const after = times();
    expect(Object.keys(after).sort()).toEqual(Object.keys(before).sort());
    for (const [day, time] of Object.entries(after)) expect([day, time]).toEqual([day, day < '2026-10-15' ? '10:00' : '11:00']);
  });

  it('a day dropped from then on keeps its earlier meetings, and a day added gets none before', async () => {
    await sync();
    await sync({ days: ['F'], keepBefore: '2026-10-15' });
    const on = days();
    expect(on).toContain('2026-10-12');
    expect(on).toContain('2026-10-14');
    expect(on).not.toContain('2026-10-09');
    expect(on).toContain('2026-10-16');
    expect(on).not.toContain('2026-10-19');
  });

  it('works in the last weeks of a term, with no meeting left it is not a failure, and a day that is no date is refused', async () => {
    await sync({ start_time: '10:00', end_time: '10:50' });
    await sync({ start_time: '11:00', end_time: '11:50', keepBefore: '2026-12-01' });
    expect(times()['2026-11-30']).toBe('10:00');
    expect(times()['2026-12-02']).toBe('11:00');
    expect(await sync({ days: ['M'], keepBefore: '2026-12-03' })).toMatchObject({ success: true });
    expect((await sync({ keepBefore: '2026-12-03' }) as { noMeetings?: boolean }).noMeetings).toBeUndefined();
    expect((await sync({ keepBefore: 'soon' })).success).toBe(false);
  });

  it('with no day given the whole term changes', async () => {
    await sync({ start_time: '10:00', end_time: '10:50' });
    await sync({ start_time: '11:00', end_time: '11:50' });
    expect(new Set(Object.values(times()))).toEqual(new Set(['11:00']));
  });
});

describe('saving a term or a break rebuilds the classes from today on (classes-02)', () => {
  const start = async () => {
    db.tables.golf_team_terms = [];
    db.tables.golf_class_exceptions = [];
    await sync();
  };
  const term = { teamId: TEAM, label: 'Fall 2026', classesStart: '2026-08-31', classesEnd: '2026-12-04', examsEnd: '2026-12-11', timeZone: NY };

  it('a saved term takes off what is after its last day and leaves days already held', async () => {
    await start();
    const before = days();
    expect((await saveTeamTerm(term)).success).toBe(true);
    const after = days();
    expect(after.at(-1)).toBe('2026-12-02');
    // The term starts on Aug 31, but the meetings before today are the record and stay.
    expect(after.filter((d) => d < '2026-10-14')).toEqual(before.filter((d) => d < '2026-10-14'));
  });

  it('a break takes its days off, and removing it puts them back at the same time of day', async () => {
    await start();
    const before = days();
    const r = await addTeamBreak({ teamId: TEAM, startsOn: '2026-11-23', endsOn: '2026-11-27' });
    expect(r.success).toBe(true);
    expect(days()).toEqual(before.filter((d) => d < '2026-11-23' || d > '2026-11-27'));
    const id = '00000000-0000-4000-8000-00000000c0de';
    db.tables.golf_class_exceptions![0]!.id = id;
    expect((await removeTeamBreak({ id, teamId: TEAM })).success).toBe(true);
    expect(days()).toEqual(before);
    const back = db.tables.golf_events!.find((e) => dayOf(e.start_time) === '2026-11-23')!;
    expect(back).toMatchObject({ team_id: TEAM, title: 'BIO 101: Biology', event_type: 'class' });
    expect([timeOf(back.start_time), timeOf(back.end_time)]).toEqual(['09:00', '09:50']);
  });

  it('a dry run counts what it would change and changes nothing', async () => {
    await start();
    const rows = structuredClone(db.tables.golf_events);
    db.tables.golf_team_terms = [{ ...FALL }];
    db.tables.golf_class_exceptions = [{ ...BREAK }];
    const planned = await rebuildTeamClassMeetings(client() as never, TEAM, { dryRun: true });
    expect(planned).toMatchObject({ added: 0, moved: 0 });
    expect(planned.removed).toBeGreaterThan(0);
    expect(db.tables.golf_events).toEqual(rows);
    expect(await rebuildTeamClassMeetings(client() as never, TEAM)).toEqual(planned);
  });

  it('touches only that team’s class rows', async () => {
    await start();
    const theirs = { id: 'x1', team_id: OTHER, title: 'Theirs', event_type: 'class', description: '[class:c9]', start_time: '2026-12-09T14:00:00Z', end_time: null };
    const practice = { id: 'x2', team_id: TEAM, title: 'Practice', event_type: 'practice', description: null, start_time: '2026-12-09T14:00:00Z', end_time: null };
    db.tables.golf_events!.push(theirs, practice);
    await saveTeamTerm(term);
    expect(db.tables.golf_events).toEqual(expect.arrayContaining([theirs, practice]));
  });

  describe('a class with no meeting left on the calendar', () => {
    const wrong = { ...term, classesStart: '2026-08-17', classesEnd: '2026-10-05', examsEnd: '2026-10-09' };
    // Added after the term began, so it has no earlier meeting to be found by.
    const late = () => sync({ keepBefore: '2026-10-19' });

    it('comes back when a term with the wrong dates is put right', async () => {
      db.tables.golf_team_terms = [];
      db.tables.golf_class_exceptions = [];
      db.tables.golf_player_classes![0] = { ...CLASS, instructor: 'Dr. Ray', credits: 3, notes: 'Lab in week 4', building: 'Coker', room: '201' };
      await late();
      expect(days()[0]).toBe('2026-10-19');
      await saveTeamTerm(wrong);
      expect(days()).toEqual([]);
      db.tables.golf_team_terms = [];
      await saveTeamTerm(term);
      expect(days()[0]).toBe('2026-10-14');
      expect(days().at(-1)).toBe('2026-12-02');
      expect(db.tables.golf_events![0]).toMatchObject({ team_id: TEAM, title: 'BIO 101: Biology', event_type: 'class', location: 'Coker - 201', description: 'Instructor: Dr. Ray\nCredits: 3\nLab in week 4\n[class:c1]', status: 'confirmed' });
      expect(timeOf(db.tables.golf_events![0]!.start_time)).toBe('09:00');
    });

    it('is still put back when another saved class ends before it starts', async () => {
      await sync();
      db.tables.golf_player_classes!.push({ ...CLASS, id: 'bad', start_time: '13:00:00', end_time: '01:50:00' });
      db.refuseBackwards = true;
      db.tables.golf_class_exceptions = [];
      const out = await rebuildTeamClassMeetings(client() as never, TEAM).catch((e) => String(e));
      expect({ out, back: days().filter((d) => d >= '2026-11-23' && d <= '2026-11-27') }).toEqual({ out: expect.objectContaining({ added: 2 }), back: ['2026-11-23', '2026-11-25'] });
    });

    it('is left alone when it has no times, when its player has left the team, or when it is another team’s', async () => {
      db.tables.golf_player_classes = [
        { ...CLASS, start_time: null, end_time: null },
        { ...CLASS, id: 'c2', player_id: 'gone' },
        { ...CLASS, id: 'c3', team_id: OTHER },
      ];
      db.tables.golf_team_members!.push({ player_id: 'gone', team_id: TEAM, status: 'removed' });
      await saveTeamTerm(term);
      expect(db.tables.golf_events).toEqual([]);
    });

    it('is not written twice when its meetings are there without the class type', async () => {
      const old = { id: 'o1', team_id: TEAM, title: 'BIO 101: Biology', event_type: 'other', description: '[class:c1]', start_time: '2026-10-19T13:00:00Z', end_time: '2026-10-19T13:50:00Z' };
      db.tables.golf_events = [old];
      await saveTeamTerm(term);
      expect(db.tables.golf_events).toEqual([old]);
    });
  });

  it('changes nothing when the team’s time zone can’t be read, rather than move meetings to another zone’s hours', async () => {
    await start();
    const before = structuredClone(db.tables.golf_events);
    db.fail = { 'select:golf_team_settings': { code: '57014', message: 'timeout' } };
    await expect(rebuildTeamClassMeetings(client() as never, TEAM)).rejects.toThrow('team time zone: timeout');
    expect(db.tables.golf_events).toEqual(before);
    // A term says its own zone, so the setting isn't needed.
    db.tables.golf_team_terms = [{ ...FALL }];
    await expect(rebuildTeamClassMeetings(client() as never, TEAM)).resolves.toMatchObject({ moved: 0 });
  });

  it('says so when the dates saved but the calendar did not follow', async () => {
    await start();
    db.fail = { 'delete:golf_events': { code: '57014', message: 'timeout' } };
    expect(await saveTeamTerm(term)).toMatchObject({ success: true, data: { classesBehind: true } });
  });
});
