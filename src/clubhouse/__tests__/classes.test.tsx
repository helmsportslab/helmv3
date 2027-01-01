import { LazyMotion, domAnimation } from 'motion/react';
import { accessibleName, expectLabelInName } from './label-in-name';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CoachHelmConsentContext, type CoachHelmConsentGate } from '@/hooks/coachhelm/coachhelm-consent';

/** Classes (P012): every numbered state in docs/clubhouse/catalog/classes.md, found by its number. */

const hapticSpy = vi.hoisted(() => vi.fn());
vi.mock('../lib/haptics', () => ({ haptic: hapticSpy }));
const report = vi.hoisted(() => vi.fn());
vi.mock('../lib/track', () => ({ chReport: report, chTrail: vi.fn(), chTagSession: vi.fn() }));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/golf/dashboard/classes' }));
const logServer = vi.hoisted(() => vi.fn());
vi.mock('../lib/track-server', () => ({ chLogServer: logServer }));
const tables = vi.hoisted(() => ({ current: {} as import('./supabase-fake').ChFakeTables }));
vi.mock('@/lib/supabase/server', async () => (await import('./supabase-fake')).fakeServer(tables));
const actions = vi.hoisted(() => ({ sync: vi.fn(), remove: vi.fn(), extract: vi.fn(), calls: [] as Array<[string, number]> }));
vi.mock('@/app/golf/actions/calendar-sync', () => ({
  syncClassToCalendar: actions.sync,
  removeClassFromCalendar: actions.remove,
  // The batch calls answer from the same per-class mocks, one result per class in the order given, so a test still sets each class's outcome.
  // A mock that rejects fails the whole call, as a lost connection does the one real call.
  removeClassesFromCalendar: async (ids: string[]) => {
    actions.calls.push(['remove', ids.length]);
    return Promise.all(ids.map(async (id) => ({ classId: id, ...(await actions.remove(id)) })));
  },
  syncClassesToCalendar: async (items: Array<{ classData: unknown; classId: string }>, playerId: string, teamId: string) => {
    actions.calls.push(['sync', items.length]);
    return Promise.all(items.map(async ({ classData, classId }) => ({ classId, ...(await actions.sync(classData, classId, playerId, teamId)) })));
  },
}));
vi.mock('@/app/golf/actions/schedule-image', () => ({ extractClassesFromScheduleImage: actions.extract }));
type Call = { table: string; op: string; args: unknown[]; filters: Array<[string, unknown[]]> };
const client = vi.hoisted(() => ({ log: [] as Call[], answers: {} as Record<string, unknown>, rpcLog: [] as Array<{ fn: string; args: Record<string, unknown> }> }));
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    // A database function nobody stubbed is one that is not applied yet (PostgREST: PGRST202), as the held import function is today.
    rpc: (fn: string, args: Record<string, unknown>) => {
      client.rpcLog.push({ fn, args });
      const a = client.answers[`rpc.${fn}`];
      return Promise.resolve({ data: null, error: { code: 'PGRST202', message: 'Could not find the function' }, ...((typeof a === 'function' ? a(args) : a) as object) });
    },
    from: (table: string) => {
      const rec: Call = { table, op: 'select', args: [], filters: [] };
      client.log.push(rec);
      const answer = () => {
        const a = client.answers[`${table}.${rec.op}`];
        return { data: null, error: null, ...((typeof a === 'function' ? a(rec) : a) as object) };
      };
      const chain: object = new Proxy(
        {},
        {
          get(_, key: string) {
            if (key === 'then') return (ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) => Promise.resolve(answer()).then(ok, bad);
            if (key === 'single' || key === 'maybeSingle') return () => Promise.resolve(answer());
            return (...args: unknown[]) => {
              if (key === 'insert' || key === 'update' || key === 'delete') {
                rec.op = key;
                rec.args = args;
              } else rec.filters.push([key, args]);
              return chain;
            };
          },
        },
      );
      return chain;
    },
  }),
}));
const session = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('@/lib/auth/session', () => ({ getGolfSessionProfile: () => Promise.resolve(session.current) }));
const teamOf = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('../routes/team', () => ({ resolveClubhouseTeam: () => Promise.resolve(teamOf.current) }));
const flag = vi.hoisted(() => ({ on: true }));
vi.mock('@/clubhouse/gate', () => ({ isClubhouseFor: () => flag.on }));

import GolfClassesPage from '@/app/golf/(dashboard)/dashboard/classes/page';
import ClassesLoading from '@/app/golf/(dashboard)/dashboard/classes/loading';
import { parseSemesterDates } from '@/lib/golf/semester';
import { loadClasses } from '../data/classes';
import {
  addDays,
  calendarGap,
  checkDraft,
  classNameOf,
  conflictFlag,
  conflictsOf,
  dayToken,
  draftOf,
  eventWhen,
  groupConflicts,
  importKey,
  inputFromDraft,
  inTerm,
  checkRows,
  lookAt,
  reviewOrder,
  timesFault,
  nextMonday,
  orderClasses,
  overlapsAmong,
  parseClassName,
  parseCredits,
  syncStartFor,
  tabParts,
  termEnd,
  termOn,
  termOptions,
  timeRange,
  toChClasses,
  inputOf,
  toImportRow,
  toTeamEvent,
  weekDates,
  type ChClass,
  type ChClassesPage,
  type ChClassInput,
  type ChClassRow,
  type ChImportRow,
} from '../data/classes-shape';
import { ClubhouseClassesRoute } from '../routes/classes';
import { ClassesNoTeam } from '../screens/classes/ClassesNoTeam';
import { ClassesSkeleton } from '../screens/classes/ClassesSkeleton';
import { ClassesView } from '../screens/classes/ClassesView';
import { CH_SLOW_SAVE_AFTER } from '../lib/use-action';
import { classifyReadError, readScheduleLive, screenFile } from '../screens/classes/import-read';
import { createLiveClassesWrites, newClassId, syncDataOf, type ChClassesWrites, type ChRemoveAllData } from '../screens/classes/writes';
import { ClubhouseMarker } from '../shell/context';
import { ToastProvider } from '../ui/Toast';
import './dialog-polyfill';
import {
  PREVIEW_CLASS_ROWS,
  PREVIEW_CLASSES,
  PREVIEW_CLASSES_CLEAR,
  PREVIEW_CLASSES_EMPTY,
  PREVIEW_CLASSES_FAILED,
  PREVIEW_CLASSES_MIXED,
  PREVIEW_PARSED,
  PREVIEW_SCHEDULE_TEXT,
} from '../preview/fixtures-classes';

const code = (c: string) => document.querySelector(`[data-ch-code="${c}"]`);
async function expectCode(c: string, text?: RegExp) {
  await waitFor(() => expect(code(c)).not.toBeNull());
  if (text) expect(code(c)!.textContent).toMatch(text);
}

/** The row the database would send back for a saved class. */
const rowFor = (id: string, i: ChClassInput, over: Partial<ChClassRow> = {}): ChClassRow => ({
  id,
  class_name: classNameOf(i.code, i.name),
  instructor: i.instructor || null,
  days: i.days,
  start_time: i.start || null,
  end_time: i.end || null,
  building: i.building || null,
  room: i.room || null,
  credits: i.credits,
  color: '#3B82F6',
  notes: i.notes || null,
  semester: i.semester || null,
  created_at: '2026-10-14T15:00:00Z',
  ...over,
});

type Fakes = { [K in keyof ChClassesWrites]: ReturnType<typeof vi.fn> };
function fakeWrites(over: Partial<ChClassesWrites> = {}): ChClassesWrites & Fakes {
  let n = 0;
  return {
    save: vi.fn(async (input: ChClassInput, editing) => ({
      success: true,
      data: { row: rowFor(editing?.id ?? `n${++n}`, input, editing ? { color: editing.color, created_at: '2026-08-21T14:00:00Z' } : {}) },
    })),
    remove: vi.fn(async () => ({ success: true })),
    removeAll: vi.fn(async (ids: string[]) => ({ success: true, data: { removed: ids, kept: [], offCalendar: [] } as ChRemoveAllData })),
    sync: vi.fn(async () => ({ success: true })),
    importRows: vi.fn(async (rows: ChImportRow[]) => ({ success: true, data: { rows: rows.map((r, i) => rowFor(`i${i}`, { ...r, semester: r.semester || 'Fall 2026' })), skipped: [] as string[] } })),
    read: vi.fn(async () => ({ ok: true as const, rows: PREVIEW_PARSED.map(toImportRow), warnings: [] as string[] })),
    ...over,
  } as ChClassesWrites & Fakes;
}
function show(data: ChClassesPage = PREVIEW_CLASSES, over: Partial<ChClassesWrites> = {}) {
  const writes = fakeWrites(over);
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse">
          <ClassesView data={data} writes={writes} />
        </div>
      </ToastProvider>
    </LazyMotion>,
  );
  return writes;
}
const card = (name: RegExp | string) => screen.getByRole('button', { name });
// A card on its way out (ListPresence, motion audit 2026-12-03) is inert and hidden: it is no longer on the deck.
const names = () => [...document.querySelectorAll('.ch-cl-card:not([data-leaving]) .ch-cl-card__name')].map((n) => n.textContent);

beforeEach(() => {
  hapticSpy.mockClear();
  report.mockClear();
  router.refresh.mockClear();
  logServer.mockClear();
  actions.sync.mockReset();
  actions.remove.mockReset();
  actions.extract.mockReset();
  actions.calls.length = 0;
  client.log.length = 0;
  client.rpcLog.length = 0;
  client.answers = {};
});
afterEach(() => {
  tables.current = {};
});

// ---------------------------------------------------------------------------
// The pure steps
// ---------------------------------------------------------------------------

describe('Classes shaping', () => {
  it('names: a code-shaped first part is the code, anything else is all name, and the stored form round-trips', () => {
    expect(parseClassName('STAT 201 - Probability and Statistics')).toEqual({ code: 'STAT 201', name: 'Probability and Statistics' });
    expect(parseClassName('Intro to Python 2 - Part 1')).toEqual({ code: '', name: 'Intro to Python 2 - Part 1' });
    expect(parseClassName('Golf Performance Lab')).toEqual({ code: '', name: 'Golf Performance Lab' });
    expect(classNameOf('STAT 201', 'Probability')).toBe('STAT 201 - Probability');
    expect(classNameOf('', 'Intro to Python 2 - Part 1')).toBe('Intro to Python 2 - Part 1');
    expect(tabParts({ code: 'STAT 201', name: 'x' })).toEqual({ top: 'STAT', bottom: '201' });
  });

  it('classes come in the order the week unfolds; a class with no fixed meeting is last; tones follow the order added', () => {
    const list = toChClasses(PREVIEW_CLASS_ROWS);
    expect(list.map((c) => c.code)).toEqual(['ECON 310', 'ENGL 105', 'STAT 201', 'BUSI 401', 'EXSS 188']);
    expect(Object.fromEntries(list.map((c) => [c.code, c.tone]))).toEqual({ 'STAT 201': 'mist', 'ECON 310': 'clay', 'BUSI 401': 'sand', 'ENGL 105': 'stone', 'EXSS 188': 'sage' });
    // Online and no-days classes come last, by name; a Saturday class after the weekdays. The order they were added still sets the tone.
    expect(PREVIEW_CLASSES_MIXED.classes.list.map((c) => c.code)).toEqual(['GEOG 110', 'ECON 310', 'STAT 201', 'BUSI 401', 'MUSC 140', 'ART 101', 'CSCI 110']);
    // A class added later takes the next tone without moving the others.
    const later = orderClasses([...list, { ...list[0]!, id: 'z', code: 'NEW 1', createdAt: '2026-10-01T00:00:00Z' }]);
    expect(later.find((c) => c.id === 'z')!.tone).toBe('mist');
    expect(later.find((c) => c.code === 'EXSS 188')!.tone).toBe('sage');
  });

  it('the term is the one in progress, its week counted from its first day, and the next one before it starts', () => {
    expect(termOn('2026-10-14')).toMatchObject({ label: 'Fall 2026', start: '2026-08-20', end: '2026-12-15', week: 8, weeks: 17, startsIn: null });
    expect(termOn('2026-08-18')).toMatchObject({ label: 'Fall 2026', week: null, startsIn: 2, progress: 0 });
    expect(termOn('2026-08-20')!.week).toBe(1);
    expect(termOn('2026-10-14')!.progress).toBeCloseTo(55 / 117, 5);
    // classes-01: the page keeps the term that is on; only a new class goes in the coming one.
    expect(termOn('2026-10-14')!.forNew).toBe('Fall 2026');
    expect(termOn('2026-08-14')).toMatchObject({ label: 'Summer 2026', forNew: 'Fall 2026' });
    expect(termOn('2026-12-08')).toMatchObject({ label: 'Fall 2026', week: 16, forNew: 'Spring 2027' });
    // Between terms it is the next one, never a winter term the player has no class in.
    expect(termOn('2026-12-22')).toMatchObject({ label: 'Spring 2027', week: null, startsIn: 24, forNew: 'Spring 2027' });
    expect(termOn('2026-12-22', ['Winter 2026'])).toMatchObject({ label: 'Winter 2026', week: 2, forNew: 'Spring 2027' });
  });

  it('classes-02 the term is the team’s own dates when the coach has saved them', () => {
    const own = [{ label: 'Fall 2026', start: '2026-08-17', end: '2026-12-04', timeZone: null }];
    expect(termOn('2026-10-14', [], own)).toMatchObject({ label: 'Fall 2026', start: '2026-08-17', end: '2026-12-04', week: 9, weeks: 16 });
    expect(termEnd('Fall 2026', { label: 'Fall 2026', end: '2026-12-04' }, own)).toBe('2026-12-04');
    expect(termEnd('Spring 2027', { label: 'Fall 2026', end: '2026-12-04' }, own)).toBe('2027-05-15');
  });

  it('a class saved with no term counts as this term; one from another term does not', () => {
    const term = { label: 'Fall 2026' };
    expect([inTerm({ semester: null }, term), inTerm({ semester: 'fall  2026' }, term), inTerm({ semester: 'Spring 2026' }, term)]).toEqual([true, true, false]);
    expect(termOptions('Fall 2026')).toEqual(['Summer 2026', 'Fall 2026', 'Winter 2026', 'Spring 2027', 'Summer 2027']);
    expect(termOptions('Fall 2026', 'Spring 2025')).toContain('Spring 2025');
    // A row saved before the term column was filled is edited in the current term, so the form isn't refused for it.
    const untermed = toChClasses([{ ...PREVIEW_CLASS_ROWS[0]!, semester: null }])[0]!;
    expect(draftOf(untermed, 'Fall 2026').semester).toBe('Fall 2026');
    expect(draftOf({ ...untermed, semester: 'Spring 2026' }, 'Fall 2026').semester).toBe('Spring 2026');
  });

  it('the week runs Monday to Sunday around today; days and dates agree', () => {
    expect(weekDates('2026-10-14')).toEqual(['2026-10-12', '2026-10-13', '2026-10-14', '2026-10-15', '2026-10-16', '2026-10-17', '2026-10-18']);
    expect(weekDates('2026-10-18')[0]).toBe('2026-10-12');
    expect(dayToken('2026-10-15')).toBe('Th');
    expect(addDays('2026-10-31', 1)).toBe('2026-11-01');
    expect(nextMonday('2026-10-14')).toBe('2026-10-19');
    expect(nextMonday('2026-10-12')).toBe('2026-10-19');
    expect(nextMonday('2026-10-18')).toBe('2026-10-19');
  });

  it('team events: a class meeting is never one, nor a cancelled event; times are read in the team zone and all-day dates are not zoned', () => {
    const base = {
      id: 'e',
      title: 'Practice',
      event_type: 'practice',
      start_time: '2026-10-15T10:15:00Z',
      end_time: '2026-10-16T00:00:00Z',
      all_day: false,
      status: 'scheduled',
      location: ' Finley GC ',
      description: null,
    };
    expect(toTeamEvent({ ...base, event_type: 'class' }, 'America/New_York')).toBeNull();
    expect(toTeamEvent({ ...base, description: 'Credits: 3 [class:abc]' }, 'America/New_York')).toBeNull();
    expect(toTeamEvent({ ...base, status: 'cancelled' }, 'America/New_York')).toBeNull();
    expect(toTeamEvent(base, 'America/New_York')).toMatchObject({ startDate: '2026-10-15', startMin: 375, endDate: '2026-10-15', endMin: 1200, allDay: false, where: 'Finley GC' });
    expect(toTeamEvent({ ...base, end_time: null }, 'America/Chicago')).toMatchObject({ startMin: 315, endMin: 315 });
    expect(toTeamEvent({ ...base, all_day: true, start_time: '2026-10-15T00:00:00Z', end_time: '2026-10-17T00:00:00Z' }, 'America/Los_Angeles')).toMatchObject({
      startDate: '2026-10-15',
      endDate: '2026-10-17',
      allDay: true,
    });
  });

  it('overlaps: the trip meets the two Thursday classes and no practice meets a class; a class with no times can overlap nothing', () => {
    const { list } = PREVIEW_CLASSES.classes;
    const hits = conflictsOf(list, PREVIEW_CLASSES.week.events, PREVIEW_CLASSES.week.dates);
    expect(hits.map((h) => [h.date, h.event.id, list.find((c) => c.id === h.classId)!.code])).toEqual([
      ['2026-10-15', 'e4', 'STAT 201'],
      ['2026-10-15', 'e4', 'BUSI 401'],
    ]);
    expect(conflictsOf(list, PREVIEW_CLASSES_CLEAR.week.events, PREVIEW_CLASSES_CLEAR.week.dates)).toEqual([]);
    expect(conflictsOf([{ id: 'x', days: ['Th'], start: null, end: null }], PREVIEW_CLASSES.week.events, PREVIEW_CLASSES.week.dates)).toEqual([]);
    const groups = groupConflicts(hits, list);
    expect(groups).toHaveLength(1);
    expect(groups[0]!.classes.map((c) => c.code)).toEqual(['STAT 201', 'BUSI 401']);
    expect(eventWhen(groups[0]!.event, '2026-10-15')).toBe('6:15 AM–8:00 PM');
    expect(conflictFlag(hits.slice(0, 1))).toBe('Overlaps Pinehurst qualifier Thu');
    expect(conflictFlag(hits)).toBe('Overlaps 2 team events');
    expect(conflictFlag([])).toBeNull();
  });

  it('a trip over several days fills the days between its ends, and an all-day event fills its day', () => {
    const trip = { id: 't', title: 'Away', type: 'travel', startDate: '2026-10-14', startMin: 12 * 60, endDate: '2026-10-16', endMin: 9 * 60, allDay: false, where: null };
    const { list } = PREVIEW_CLASSES.classes;
    const hits = conflictsOf(list, [trip], PREVIEW_CLASSES.week.dates).map((h) => `${h.date} ${list.find((c) => c.id === h.classId)!.code}`);
    // From Wednesday noon: ENGL (13:25) but not ECON (before noon). All of Thursday. Until Friday 9:00: EXSS (8:00), but not ENGL (13:25).
    expect(hits).toEqual(['2026-10-14 ENGL 105', '2026-10-15 STAT 201', '2026-10-15 BUSI 401', '2026-10-16 EXSS 188']);
    expect(eventWhen(trip, '2026-10-14')).toBe('From 12:00 PM');
    expect(eventWhen(trip, '2026-10-15')).toBe('All day');
    const allDay = { ...trip, allDay: true, startDate: '2026-10-13', endDate: '2026-10-13' };
    expect(conflictsOf(list, [allDay], PREVIEW_CLASSES.week.dates).map((h) => list.find((c) => c.id === h.classId)!.code)).toEqual(['STAT 201', 'BUSI 401']);
  });

  it('overlaps among classes: shared days and overlapping times; the same schedule is exact', () => {
    const stat = PREVIEW_CLASSES.classes.list.find((c) => c.code === 'STAT 201')!;
    const draft = (days: string[], start: string, end: string) => ({ id: 'new', days, start, end });
    expect(overlapsAmong(draft(['T', 'Th'], '09:00', '10:15'), [stat])).toMatchObject([{ exact: true, days: ['T', 'Th'] }]);
    expect(overlapsAmong(draft(['T'], '10:00', '11:00'), [stat])).toMatchObject([{ exact: false, days: ['T'] }]);
    expect(overlapsAmong(draft(['T'], '10:15', '11:00'), [stat])).toEqual([]);
    expect(overlapsAmong(draft(['W'], '09:00', '10:15'), [stat])).toEqual([]);
    expect(overlapsAmong(draft([], '09:00', '10:15'), [stat])).toEqual([]);
  });

  it('CH-12101 CH-12102 CH-12103 a class needs its course code, name and term', () => {
    const blank = { ...draftOf(null, ''), semester: '' };
    expect(checkDraft(blank, [], null).map((i) => [i.code, i.field])).toEqual([
      ['CH-12101', 'code'],
      ['CH-12102', 'name'],
      ['CH-12103', 'semester'],
    ]);
    expect(checkDraft({ ...blank, code: 'GEOG 110', name: 'Global', semester: 'Fall 2026' }, [], null)).toEqual([]);
    expect(checkDraft({ ...blank, code: '  ', name: 'Global', semester: 'Fall 2026' }, [], null).map((i) => i.code)).toEqual(['CH-12101']);
  });

  it('CH-12104 CH-12105 the times are both or neither, and it ends after it starts', () => {
    const ok = { ...draftOf(null, 'Fall 2026'), code: 'X 1', name: 'X' };
    expect(checkDraft({ ...ok, start: '10:00', end: '09:00' }, [], null).map((i) => i.code)).toEqual(['CH-12104']);
    expect(checkDraft({ ...ok, start: '10:00', end: '10:00' }, [], null).map((i) => i.code)).toEqual(['CH-12104']);
    expect(checkDraft({ ...ok, start: '10:00', end: '' }, [], null).map((i) => i.code)).toEqual(['CH-12105']);
    expect(checkDraft({ ...ok, start: '', end: '11:00' }, [], null).map((i) => i.code)).toEqual(['CH-12105']);
    expect(checkDraft({ ...ok, start: '10:00', end: '11:00' }, [], null)).toEqual([]);
    expect(checkDraft(ok, [], null)).toEqual([]);
  });

  it('CH-12106 credits are a whole number from 0 to 12, or blank', () => {
    const ok = { ...draftOf(null, 'Fall 2026'), code: 'X 1', name: 'X' };
    for (const bad of ['13', '-1', '2.5', 'three', '100']) expect(checkDraft({ ...ok, credits: bad }, [], null).map((i) => i.code)).toEqual(['CH-12106']);
    for (const good of ['', '0', '3', '12', ' 4 ']) expect(checkDraft({ ...ok, credits: good }, [], null)).toEqual([]);
    expect(parseCredits('')).toEqual({ ok: true, value: null });
    expect(parseCredits('4')).toEqual({ ok: true, value: 4 });
  });

  it('CH-12107 a class at exactly another class’s days and times is refused, unless it is that class being edited', () => {
    const stat = PREVIEW_CLASSES.classes.list.find((c) => c.code === 'STAT 201')!;
    const same = { ...draftOf(null, 'Fall 2026'), code: 'X 1', name: 'X', days: ['T', 'Th'], start: '09:00', end: '10:15' };
    expect(checkDraft(same, [stat], null).map((i) => [i.code, i.field])).toEqual([['CH-12107', 'duplicate']]);
    expect(checkDraft(same, [stat], null)[0]!.message).toContain('STAT 201 already meets at exactly this time');
    expect(checkDraft(same, [stat], stat.id)).toEqual([]);
    expect(checkDraft({ ...same, end: '10:30' }, [stat], null)).toEqual([]);
  });

  it('a draft becomes the input a save takes: trimmed, days in order, credits a number', () => {
    const d = { ...draftOf(null, 'Fall 2026'), code: ' GEOG 110 ', name: ' Global ', days: ['W', 'M', 'Sa'], credits: '3', room: ' 111 ' };
    expect(inputFromDraft(d)).toMatchObject({ code: 'GEOG 110', name: 'Global', days: ['M', 'W', 'Sa'], credits: 3, room: '111' });
    expect(timeRange('11:30', '12:45')).toBe('11:30 AM–12:45 PM');
    expect(timeRange('09:00', '10:15')).toBe('9:00–10:15 AM');
    expect(timeRange('', '10:15')).toBeNull();
  });

  it('121502 CH-12002 a class goes on the calendar from next Monday only when that is inside its own term and leaves the term standing; otherwise from the term’s own window', () => {
    // In this term, with weeks left; a class saved with no term is in the current one.
    expect(syncStartFor('Fall 2026', 'Fall 2026', '2026-10-14')).toBe('2026-10-19');
    expect(syncStartFor(null, 'Fall 2026', '2026-10-14')).toBe('2026-10-19');
    // Next term, read in October: the sync refuses a start outside the term ("Could not determine semester dates").
    expect(syncStartFor('Spring 2027', 'Fall 2026', '2026-10-14')).toBeUndefined();
    expect(parseSemesterDates('Spring 2027', '2026-10-19')).toBeNull();
    // Fall, read in early summer: a start before the term begins makes the sync re-derive Summer, so a Fall class was put on a Summer window.
    expect(syncStartFor('Fall 2026', 'Summer 2026', '2026-07-08')).toBeUndefined();
    expect(parseSemesterDates('Fall 2026', '2026-07-13')).toEqual({ start: '2026-07-13', end: '2026-08-15' });
    expect(syncStartFor('Fall 2026', 'Summer 2026', '2026-07-20')).toBeUndefined();
    // The last weeks of a term: under 21 days left, which the sync reads as another term, so the term's own window is used.
    expect(syncStartFor('Fall 2026', 'Fall 2026', '2026-11-25')).toBeUndefined();
    expect(parseSemesterDates('Fall 2026', '2026-11-30')?.end).not.toBe('2026-12-15');
    // A label that is not a term has no window.
    expect(syncStartFor('Fall', 'Fall 2026', '2026-10-14')).toBeUndefined();
    // Whenever a start is offered, the sync's window for it is exactly the class's own term.
    expect(parseSemesterDates('Fall 2026', syncStartFor('Fall 2026', 'Fall 2026', '2026-10-14'))).toEqual({ start: '2026-10-19', end: '2026-12-15' });
  });

  it('120516 CH-12107 a class is only the same as another in its own term: last spring’s class at the same days and times does not refuse this fall’s', () => {
    const stat = PREVIEW_CLASSES.classes.list.find((c) => c.code === 'STAT 201')!;
    const same = { ...draftOf(null, 'Fall 2026'), code: 'X 1', name: 'X', days: ['T', 'Th'], start: '09:00', end: '10:15' };
    const spring = { ...stat, id: 'sp', semester: 'Spring 2026' };
    expect(checkDraft(same, [spring], null, 'Fall 2026')).toEqual([]);
    expect(checkDraft({ ...same, semester: 'Spring 2026' }, [spring], null, 'Fall 2026').map((i) => i.code)).toEqual(['CH-12107']);
    // A class saved with no term is in the current term: it refuses a draft in this term, and not one in next term.
    const untermed = { ...stat, id: 'nt', semester: null };
    expect(checkDraft(same, [untermed], null, 'Fall 2026').map((i) => i.code)).toEqual(['CH-12107']);
    expect(checkDraft({ ...same, semester: 'Spring 2027' }, [untermed], null, 'Fall 2026')).toEqual([]);
  });

  it('CAL-C34 a class whose end is before its start is refused in words, on a save and on an import, and nothing is written', async () => {
    const row = importRow({ start: '18:00', end: '08:45' });
    expect(timesFault(row)).toBe('GEOG 110 ends before it starts. Change its times and save again.');
    expect(timesFault(importRow({ end: '' }))).toBe('GEOG 110 needs both a start and an end time.');
    expect(timesFault(importRow({ start: '', end: '' }))).toBeNull();
    expect(timesFault(importRow())).toBeNull();
  });

  it('CH-12304 a class with days and no full time is not on the calendar for want of a time, and one with no days for want of days', () => {
    const stat = PREVIEW_CLASSES.classes.list.find((c) => c.code === 'STAT 201')!;
    expect(calendarGap(stat)).toBeNull();
    expect(calendarGap({ ...stat, start: null, end: null })).toBe('time');
    expect(calendarGap({ ...stat, end: null })).toBe('time');
    expect(calendarGap({ ...stat, start: null })).toBe('time');
    expect(calendarGap({ ...stat, days: [] })).toBe('days');
    expect(calendarGap({ ...stat, days: [], start: null, end: null })).toBe('days');
  });

  const importRow = (over: Partial<ChImportRow> = {}): ChImportRow => ({ ...toImportRow(PREVIEW_PARSED[0]!), ...over });

  it('CAL-C34 a class that can’t be saved as it was read says what is wrong with it', () => {
    const at = (over: Partial<ChImportRow>) => lookAt(importRow(over));
    expect(at({})).toBeNull();
    expect(at({ days: [] })).toBe('No meeting days found');
    expect(at({ start: '', end: '' })).toBe('No time found');
    expect(at({ days: [], start: '', end: '' })).toBe('No days or time found');
    expect(at({ start: '18:00', end: '08:45' })).toBe('Ends before it starts');
    expect(at({ end: '' })).toBe('No end time found');
    expect(at({ start: '' })).toBe('No start time found');
    expect(at({ code: '', name: '' })).toBe('No course name found');
    // Said to have no set time: an answer. A start with no end is still a gap.
    expect(at({ days: [], start: '', end: '', arranged: true })).toBeNull();
    expect(at({ end: '', arranged: true })).toBe('No end time found');
  });

  it('CAL-C34 times that are possible but unlikely are worth a look and hold nothing', () => {
    const check = (...rows: ChImportRow[]) => [...checkRows(rows).values()];
    expect(check(importRow())).toEqual([]);
    expect(check(importRow({ start: '09:00', end: '13:30' }))).toEqual([{ text: 'Longer than 4 hours. Check the times', holds: false }]);
    expect(check(importRow({ start: '05:30', end: '06:20' }))).toEqual([{ text: 'Starts before 7 AM. Check the time', holds: false }]);
    expect(check(importRow(), importRow({ key: 'b', code: 'HIST 210' })).map((c) => c.text)).toEqual(['Same time as HIST 210', 'Same time as GEOG 110']);
    // Two at one time in different terms never meet.
    expect(check(importRow(), importRow({ key: 'b', code: 'HIST 210', semester: 'Spring 2027' }))).toEqual([]);
  });

  it('CAL-C36 an end read as a morning before an evening start is moved twelve hours on, and asked about', () => {
    const row = toImportRow({ ...PREVIEW_PARSED[0]!, start_time: '18:00', end_time: '08:45' });
    expect(row).toMatchObject({ start: '18:00', end: '20:45', endMoved: true });
    expect(checkRows([row]).get(row.key)).toEqual({ text: 'Ends at 8:45 PM? The schedule didn’t say AM or PM', holds: false });
    // Moving it wouldn't put it after the start: left as it was read, and held.
    const stuck = toImportRow({ ...PREVIEW_PARSED[0]!, start_time: '18:00', end_time: '14:00' });
    expect(stuck).toMatchObject({ end: '14:00' });
    expect(checkRows([stuck]).get(stuck.key)).toEqual({ text: 'Ends before it starts', holds: true });
  });

  it('CAL-C33 the review puts what holds the import first, then what is worth a look, and keeps the schedule’s order otherwise', () => {
    const rows = [importRow({ key: 'a', code: 'A 1', days: ['M'] }), importRow({ key: 'b', code: 'B 1', days: ['T'], start: '05:00', end: '05:50' }), importRow({ key: 'c', code: 'C 1', days: [] }), importRow({ key: 'd', code: 'D 1', days: ['W'] })];
    expect(reviewOrder(rows).map((r) => r.key)).toEqual(['c', 'b', 'a', 'd']);
  });

  it('a location with no building becomes the building', () => {
    const rows = PREVIEW_PARSED.map(toImportRow);
    expect(rows.map((r) => r.code)).toEqual(['GEOG 110', 'MATH 232', 'ART 101', 'PHIL 150', 'STAT 201']);
    expect(lookAt(rows.find((r) => r.code === 'PHIL 150')!)).toBe('No days or time found');
    expect(rows.find((r) => r.code === 'GEOG 110')).toMatchObject({ days: ['M', 'W'], start: '15:30', end: '16:45' });
    expect(toImportRow({ ...PREVIEW_PARSED[0]!, building: '', room: '', location: 'Hall 1' })).toMatchObject({ building: 'Hall 1', room: '' });
    // A room with no building isn't taken for one.
    expect(toImportRow({ ...PREVIEW_PARSED[0]!, building: '', room: '111', location: 'Hall 1 111' })).toMatchObject({ building: '', room: '111' });
    expect(importKey('STAT 201 - X', null)).toBe('STAT 201 - X|||');
    // The same class in another term is another class.
    // A term is one term however it is typed, as `sameTerm` and the database function read it.
    expect(importKey('STAT 201 - X', 'Fall 2026')).toBe('STAT 201 - X|||fall 2026');
    expect(importKey('STAT 201 - X', ' fall  2026 ')).toBe(importKey('STAT 201 - X', 'Fall 2026'));
    expect(importKey('STAT 201 - X', 'Fall 2026')).not.toBe(importKey('STAT 201 - X', 'Spring 2027'));
  });
});

// ---------------------------------------------------------------------------
// The loader
// ---------------------------------------------------------------------------

describe('Classes loader', () => {
  const filter = (f: Array<[string, unknown[]]>, op: string, col: string) => f.find(([k, a]) => k === op && a[0] === col)?.[1][1];
  const trip = {
    id: 'e4',
    title: 'Pinehurst qualifier',
    event_type: 'travel',
    start_time: '2026-10-15T10:15:00Z',
    end_time: '2026-10-16T00:00:00Z',
    all_day: false,
    status: 'scheduled',
    location: 'Pinehurst No. 2',
    description: null,
  };
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-14T16:00:00Z'));
  });
  afterEach(() => vi.useRealTimers());

  it('reads the player’s own classes and the team’s events, in the team’s zone, and shapes both', async () => {
    let classFilters: Array<[string, unknown[]]> = [];
    let eventFilters: Array<[string, unknown[]]> = [];
    tables.current = {
      golf_team_settings: { data: { timezone: 'America/New_York' } },
      golf_player_classes: (f) => {
        classFilters = f;
        return { data: PREVIEW_CLASS_ROWS };
      },
      golf_events: (f) => {
        // The other read of the table is the classes' own meetings (CAL-C40).
        if (filter(f, 'eq', 'event_type') === 'class') return { data: [] };
        // And the trips still to come this term (classes-week.test.ts holds what they become).
        if (filter(f, 'in', 'event_type')) return { data: [] };
        eventFilters = f;
        return {
          data: [
            trip,
            { ...trip, id: 'cls', event_type: 'class', description: 'Credits: 3 [class:abc]' },
            { ...trip, id: 'gone', status: 'cancelled' },
            { ...trip, id: 'mon', event_type: 'practice', title: 'Practice', start_time: '2026-10-12T19:30:00Z', end_time: '2026-10-12T21:30:00Z' },
          ],
        };
      },
    };
    const d = await loadClasses({ playerId: 'p1', teamId: 't1' });
    expect(d.todayIso).toBe('2026-10-14');
    expect(d.term).toMatchObject({ label: 'Fall 2026', week: 8 });
    expect(d.classes.error).toBe(false);
    expect(d.classes.list.map((c) => c.code)).toEqual(['ECON 310', 'ENGL 105', 'STAT 201', 'BUSI 401', 'EXSS 188']);
    expect(d.classes.list.find((c) => c.code === 'STAT 201')).toMatchObject({
      name: 'Probability and Statistics',
      days: ['T', 'Th'],
      start: '09:00',
      end: '10:15',
      location: 'Hanes Hall 120',
      credits: 3,
      semester: 'Fall 2026',
    });
    expect(d.week.dates[0]).toBe('2026-10-12');
    expect(d.week.error).toBe(false);
    // The class meeting and the cancelled event are not the team's week.
    expect(d.week.events.map((e) => e.id)).toEqual(['e4', 'mon']);
    expect(d.week.events[0]).toMatchObject({ startDate: '2026-10-15', startMin: 375, endMin: 1200 });
    expect(d.week.events[1]).toMatchObject({ startDate: '2026-10-12', startMin: 930, endMin: 1050 });
    // Scoped to the player, and to the team's events that are not classes.
    expect(filter(classFilters, 'eq', 'player_id')).toBe('p1');
    expect(filter(eventFilters, 'eq', 'team_id')).toBe('t1');
    expect(filter(eventFilters, 'neq', 'event_type')).toBe('class');
  });

  it('reads the trips still to come this term from both tables, each once, and a failed read of either is said and never an empty list', async () => {
    const ahead: Array<Array<[string, unknown[]]>> = [];
    let trips: { data?: unknown; error?: unknown } = {
      data: [
        { id: 'i1', event_id: 'e4', event_name: null, destination: 'Pinehurst', departure_date: '2026-10-14', departure_time: '18:00:00', return_date: '2026-10-16', return_time: '21:00:00' },
        { id: 'i2', event_id: null, event_name: 'Spring trip', destination: 'Tampa', departure_date: '2026-11-20', departure_time: null, return_date: '2026-11-22', return_time: null },
      ],
    };
    tables.current = {
      golf_team_settings: { data: { timezone: 'America/New_York' } },
      golf_player_classes: { data: PREVIEW_CLASS_ROWS },
      golf_events: (f) => {
        if (!filter(f, 'in', 'event_type')) return { data: [] };
        ahead.push(f);
        return { data: [trip, { ...trip, id: 'gone', status: 'cancelled' }] };
      },
      golf_travel_itineraries: () => trips,
    };
    const d = await loadClasses({ playerId: 'p1', teamId: 't1' });
    expect(filter(ahead[0]!, 'eq', 'team_id')).toBe('t1');
    expect(filter(ahead[0]!, 'in', 'event_type')).toEqual(['travel', 'tournament', 'qualifier']);
    expect(d.ahead).toMatchObject({ error: false });
    expect(d.ahead!.trips.map((t) => [t.id, t.startDate, t.endDate])).toEqual([
      ['e4', '2026-10-14', '2026-10-16'],
      ['trip:i2', '2026-11-20', '2026-11-22'],
    ]);
    // Noon in New York, for now on the page.
    expect(d.clock).toMatchObject({ day: '2026-10-14', minute: 720 });
    trips = { error: { message: 'down' } };
    expect((await loadClasses({ playerId: 'p1', teamId: 't1' })).ahead).toEqual({ trips: [], error: true });
  });

  it('a trip whose event is outside the list has it read by id: a practice’s trip is there, a cancelled event’s is not, and a failed read is said', async () => {
    const itinerary = (id: string, event_id: string) => ({ id, event_id, event_name: null, destination: 'Pinehurst', departure_date: '2026-11-05', departure_time: '12:00:00', return_date: '2026-11-06', return_time: '18:00:00' });
    const asked: unknown[] = [];
    let linked: { data?: unknown; error?: unknown } = { data: [{ ...trip, id: 'p9', title: 'Away practice', event_type: 'practice', start_time: '2026-11-06T14:00:00Z', end_time: '2026-11-06T17:00:00Z' }, { ...trip, id: 'off', status: 'cancelled' }] };
    tables.current = {
      golf_team_settings: { data: { timezone: 'America/New_York' } },
      golf_player_classes: { data: PREVIEW_CLASS_ROWS },
      golf_events: (f) => {
        const ids = filter(f, 'in', 'id');
        if (!ids) return { data: [] };
        asked.push(ids, filter(f, 'eq', 'team_id'));
        return linked;
      },
      golf_travel_itineraries: { data: [itinerary('a', 'p9'), itinerary('b', 'off')] },
    };
    const d = await loadClasses({ playerId: 'p1', teamId: 't1' });
    expect(asked).toEqual([['p9', 'off'], 't1']);
    expect(d.ahead!.trips.map((t) => [t.id, t.startDate, t.endDate])).toEqual([['p9', '2026-11-05', '2026-11-06']]);
    linked = { error: { message: 'down' } };
    expect((await loadClasses({ playerId: 'p1', teamId: 't1' })).ahead).toEqual({ trips: [], error: true });
  });

  it('“today” is the team’s day: in the evening in New York it is already tomorrow in UTC, and the week follows the team', async () => {
    vi.setSystemTime(new Date('2026-10-18T02:00:00Z'));
    tables.current = { golf_team_settings: { data: { timezone: 'America/New_York' } }, golf_player_classes: { data: [] }, golf_events: { data: [] } };
    const d = await loadClasses({ playerId: 'p1', teamId: 't1' });
    expect(d.todayIso).toBe('2026-10-17');
    expect(d.week.dates[0]).toBe('2026-10-12');
  });

  describe('CAL-C40 a class that never reached the calendar', () => {
    const withMeetings = (answer: (f: Array<[string, unknown[]]>) => { data?: unknown; error?: unknown }) => {
      tables.current = {
        golf_team_settings: { data: { timezone: 'America/New_York' } },
        golf_player_classes: { data: PREVIEW_CLASS_ROWS },
        golf_events: (f) => (filter(f, 'eq', 'event_type') === 'class' ? answer(f) : { data: [] }),
      };
    };
    const tagged = (ids: string[]) => ids.map((id) => ({ description: `Credits: 3\n[class:${id}]` }));

    it('is named by the load, so the warning is still there on the next visit', async () => {
      const [missing, ...placed] = PREVIEW_CLASS_ROWS.map((r) => r.id);
      let asked: Array<[string, unknown[]]> = [];
      withMeetings((f) => {
        asked = f;
        return { data: tagged(placed) };
      });
      const d = await loadClasses({ playerId: 'p1', teamId: 't1' });
      expect(d.offCalendar).toEqual([missing]);
      expect(filter(asked, 'eq', 'team_id')).toBe('t1');
      expect(filter(asked, 'gte', 'start_time')).toBe('2026-08-20T00:00:00Z');
    });

    it('a read that failed, or came back too full to be whole, claims nothing', async () => {
      withMeetings(() => ({ error: { message: 'boom' } }));
      expect((await loadClasses({ playerId: 'p1', teamId: 't1' })).offCalendar).toBeUndefined();
      expect(logServer).toHaveBeenCalledWith('classes', 'classMeetings', expect.anything(), 'calendar');
      withMeetings(() => ({ data: tagged(Array<string>(1000).fill('someone')) }));
      expect((await loadClasses({ playerId: 'p1', teamId: 't1' })).offCalendar).toBeUndefined();
    });

    it('a class with nothing left to meet this term, or no days or times, is not missing', async () => {
      vi.setSystemTime(new Date('2026-12-15T16:00:00Z'));
      withMeetings(() => ({ data: [] }));
      expect((await loadClasses({ playerId: 'p1', teamId: 't1' })).offCalendar ?? []).toEqual([]);
    });
  });

  it('122101 CH-12201 a failed classes read is an error, logged, never an empty schedule', async () => {
    tables.current = { golf_team_settings: { data: null }, golf_player_classes: { error: { message: 'boom' } }, golf_events: { data: [] } };
    const d = await loadClasses({ playerId: 'p1', teamId: 't1' });
    expect(d.classes).toEqual({ list: [], error: true });
    expect(logServer).toHaveBeenCalledWith('classes', 'classes', expect.anything(), 'calendar');
    expect(d.week.error).toBe(false);
  });

  it('122101 CH-12202 a failed events read is its own error: the classes load, and no overlap is claimed', async () => {
    tables.current = { golf_team_settings: { data: null }, golf_player_classes: { data: PREVIEW_CLASS_ROWS }, golf_events: { error: { message: 'boom' } } };
    const d = await loadClasses({ playerId: 'p1', teamId: 't1' });
    expect(d.week).toMatchObject({ error: true, events: [] });
    expect(d.classes.list).toHaveLength(5);
    expect(logServer).toHaveBeenCalledWith('classes', 'events', expect.anything(), 'calendar');
  });
});

describe('Classes route and page', () => {
  const inProviders = (node: React.ReactNode) =>
    render(
      <LazyMotion features={domAnimation}>
        <ToastProvider>{node}</ToastProvider>
      </LazyMotion>,
    );

  it('120801 is for players: a coach session renders nothing here', async () => {
    session.current = { userId: 'u1', role: 'coach', coach: { id: 'c1' }, player: null };
    expect(await ClubhouseClassesRoute()).toBeNull();
  });

  it('CH-12305 a player on no team gets the no-team page, with the way to join, and nothing to add', async () => {
    session.current = { userId: 'u2', role: 'player', coach: null, player: { id: 'p1' } };
    teamOf.current = null;
    inProviders((await ClubhouseClassesRoute())!);
    await expectCode('CH-12305', /You aren’t on a team yet/);
    expect(screen.getByRole('link', { name: 'Open team settings' }).getAttribute('href')).toBe('/golf/dashboard/settings?section=golf');
    expect(screen.queryByRole('button', { name: /Add|Import/ })).toBeNull();
  });

  it('120101 a player on a team sees their classes, read on the server', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-14T16:00:00Z'));
    session.current = { userId: 'u2', role: 'player', coach: null, player: { id: 'p1' } };
    teamOf.current = { role: 'player', teamId: 't1', playerId: 'p1' };
    tables.current = { golf_team_settings: { data: { timezone: 'America/New_York' } }, golf_player_classes: { data: PREVIEW_CLASS_ROWS }, golf_events: { data: [] } };
    inProviders((await ClubhouseClassesRoute())!);
    vi.useRealTimers();
    expect(screen.getByRole('heading', { level: 1, name: 'Classes' })).toBeTruthy();
    expect(names()).toEqual(['Intermediate Macroeconomics', 'Writing in the Disciplines', 'Probability and Statistics', 'Corporate Finance', 'Golf Performance Lab']);
  });

  it('the page gives a player the Classes screen; a coach gets nothing from it (the frame shows a coach its not-rebuilt state)', async () => {
    session.current = { userId: 'u2', role: 'player', coach: null, player: { id: 'p1' } };
    expect((await GolfClassesPage()) as { type: unknown }).toMatchObject({ type: ClubhouseClassesRoute });
    session.current = { userId: 'u1', role: 'coach', coach: { id: 'c1' }, player: null };
    expect(await GolfClassesPage()).toBeNull();
    // A coach who also has a player profile is still a coach here: Classes is the player's page.
    session.current = { userId: 'u1', role: 'coach', coach: { id: 'c1' }, player: { id: 'p9' } };
    expect(await GolfClassesPage()).toBeNull();
    session.current = null;
    expect(await GolfClassesPage()).toBeNull();
  });

  it('CH-12401 the route skeleton holds the page shape and says it is loading', async () => {
    render(<ClassesSkeleton />);
    await expectCode('CH-12401');
    expect(screen.getByRole('main', { name: 'Loading your classes' }).getAttribute('aria-busy')).toBe('true');
    // Two shapes, one per width: the desktop's and the phone's. Each keeps what is already known: the title is the real word,
    // the term card is its green plate, and the cards every player has are named.
    const desk = [...document.querySelectorAll('.ch-cl-sk.is-desk')];
    const phone = [...document.querySelectorAll('.ch-cl-sk.is-phone')];
    expect([desk.length, phone.length]).toEqual([2, 2]);
    expect(desk[0]!.querySelector('h1')!.textContent).toBe('Classes');
    expect(phone[0]!.querySelector('.ch-large-title')!.textContent).toBe('Classes');
    const named = (d: Element) => [...d.querySelectorAll('h2')].map((h) => h.textContent);
    // Overlaps is only there in a week that has one, so the wait doesn't promise it.
    expect(named(desk[1]!)).toEqual(['Your week', 'Today', 'Open time', 'Golf during class', 'Exams', 'Your classes', 'What your coach sees']);
    expect(named(phone[1]!)).toEqual(['Today', 'Your week', 'Golf during class', 'Exams', 'Open time', 'Your classes']);
    // The page's own cards wait: the term card, and a row for each of five classes.
    for (const d of [desk[1]!, phone[1]!]) expect(d.querySelectorAll('.ch-cl-term')).toHaveLength(1);
    expect(desk[1]!.querySelectorAll('.ch-cl-card')).toHaveLength(5);
    expect(phone[1]!.querySelectorAll('.ch-cl-card')).toHaveLength(5);
    // The shapes are drawing: a screen reader hears "Loading your classes" once, from the page.
    for (const d of document.querySelectorAll('main > div')) expect(d.getAttribute('aria-hidden')).toBe('true');
  });

  it('the no-team page draws without the router (it is a server component)', () => {
    inProviders(<ClassesNoTeam />);
    expect(screen.getByRole('heading', { level: 1, name: 'Classes' })).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// The live writes
// ---------------------------------------------------------------------------

describe('Classes live writes', () => {
  const live = () => createLiveClassesWrites({ playerId: 'p1', teamId: 't1', term: 'Fall 2026' });
  const input = (over: Partial<ChClassInput> = {}): ChClassInput => ({
    code: 'GEOG 110',
    name: 'Global Environmental Change',
    instructor: ' Dr. J. Alvarez ',
    days: ['W', 'M'],
    start: '15:30',
    end: '16:45',
    building: 'Carroll Hall',
    room: ' 111 ',
    credits: 3,
    semester: 'Fall 2026',
    notes: '',
    ...over,
  });
  const saved = rowFor('new-1', input());
  const last = (op: string, table = 'golf_player_classes') => client.log.filter((c) => c.table === table && c.op === op).at(-1)!;

  it('saves a class as the current page does: "CODE - Name", NULL for a missing time, the days in order, the term written once', async () => {
    client.answers['golf_player_classes.insert'] = { data: saved };
    const res = await live().save(input({ start: '', end: '', semester: '  ' }), null, 'new-1');
    expect(res).toMatchObject({ success: true, data: { row: { id: 'new-1' } } });
    const c = last('insert');
    expect(c.args[0]).toMatchObject({
      player_id: 'p1',
      team_id: 't1',
      class_name: 'GEOG 110 - Global Environmental Change',
      instructor: 'Dr. J. Alvarez',
      days: ['M', 'W'],
      start_time: null,
      end_time: null,
      building: 'Carroll Hall',
      room: '111',
      credits: 3,
      semester: 'Fall 2026',
      notes: null,
    });
    expect((c.args[0] as { color: string }).color).toMatch(/^#[0-9A-F]{6}$/i);
  });

  it('120609 an edit updates only that player’s row, keeps its color, and a row a policy hides is a failure, not "saved"', async () => {
    const cls = toChClasses([PREVIEW_CLASS_ROWS[0]!])[0]!;
    client.answers['golf_player_classes.update'] = { data: [PREVIEW_CLASS_ROWS[0]] };
    expect(await live().save(input(), cls, 'new-1')).toMatchObject({ success: true });
    const c = last('update');
    expect(c.filters).toEqual(
      expect.arrayContaining([
        ['eq', ['id', cls.id]],
        ['eq', ['player_id', 'p1']],
      ]),
    );
    expect((c.args[0] as { color: string }).color).toBe('#3B82F6');
    client.answers['golf_player_classes.update'] = { data: [] };
    expect(await live().save(input(), cls, 'new-1')).toMatchObject({ success: false, error: expect.stringContaining('Nothing was saved') });
    client.answers['golf_player_classes.update'] = { error: { message: 'denied' } };
    expect(await live().save(input(), cls, 'new-1')).toEqual({ success: false, error: 'denied' });
    client.answers['golf_player_classes.insert'] = { error: { message: 'no' } };
    expect(await live().save(input(), null, 'new-1')).toEqual({ success: false, error: 'no' });
  });

  it('CAL-C78 an edit sends only what was changed, so a page left open never puts back the room another one changed', async () => {
    const cls = toChClasses([PREVIEW_CLASS_ROWS[0]!])[0]!;
    client.answers['golf_player_classes.update'] = { data: [PREVIEW_CLASS_ROWS[0]] };
    await live().save({ ...inputOf(cls), end: '10:20' }, cls, 'new-1');
    // The two times go together, so one page's start can never meet another's end.
    expect(last('update').args[0]).toEqual({ start_time: '09:00', end_time: '10:20', color: cls.color });
    await live().save({ ...inputOf(cls), room: '', notes: 'Bring the lab book' }, cls, 'new-1');
    expect(last('update').args[0]).toEqual({ room: null, notes: 'Bring the lab book', color: cls.color });
    // A row saved before terms were stored gets the one the form shows.
    await live().save(inputOf({ ...cls, semester: null }), { ...cls, semester: null }, 'new-1');
    expect(last('update').args[0]).toEqual({ semester: 'Fall 2026', color: cls.color });
  });

  it('removing takes the class off the calendar first, and the class row only if that worked', async () => {
    actions.remove.mockResolvedValueOnce({ success: false, error: 'events locked' });
    const w = live();
    expect(await w.remove('k1')).toMatchObject({ success: false, error: expect.stringContaining('events locked. The class was kept') });
    expect(client.log.filter((c) => c.op === 'delete')).toHaveLength(0);
    actions.remove.mockRejectedValueOnce(new Error('network'));
    expect(await w.remove('k1')).toMatchObject({ success: false, error: expect.stringContaining('The class was kept') });
    expect(report).toHaveBeenCalled();
    actions.remove.mockResolvedValueOnce({ success: true });
    expect(await w.remove('k1')).toEqual({ success: true });
    expect(last('delete').filters).toEqual(
      expect.arrayContaining([
        ['eq', ['id', 'k1']],
        ['eq', ['player_id', 'p1']],
      ]),
    );
    actions.remove.mockResolvedValueOnce({ success: true });
    client.answers['golf_player_classes.delete'] = { error: { message: 'gone wrong' } };
    // Off the calendar already: the answer says so, for the page's flag and hint.
    expect(await w.remove('k1')).toEqual({ success: false, error: 'It is off your calendar but still on your schedule. Try again to finish removing it.', data: { offCalendar: true } });
  });

  it('delete all takes every class off the calendar first, one by one, then deletes only the ones that came off, in one statement scoped to the player', async () => {
    actions.remove.mockImplementation(async (id: string) => (id === 'k2' ? { success: false, error: 'events locked' } : { success: true }));
    let calendarCallsAtDelete = -1;
    client.answers['golf_player_classes.delete'] = () => {
      calendarCallsAtDelete = actions.remove.mock.calls.length;
      return { data: [{ id: 'k1' }, { id: 'k3' }] };
    };
    const res = await live().removeAll(['k1', 'k2', 'k3']);
    expect(actions.remove.mock.calls.map((c) => c[0])).toEqual(['k1', 'k2', 'k3']);
    expect(calendarCallsAtDelete).toBe(3);
    expect(client.log.filter((c) => c.op === 'delete')).toHaveLength(1);
    expect(last('delete').filters).toEqual(
      expect.arrayContaining([
        ['in', ['id', ['k1', 'k3']]],
        ['eq', ['player_id', 'p1']],
      ]),
    );
    expect(res).toEqual({
      success: false,
      error: expect.stringContaining('kept'),
      data: { removed: ['k1', 'k3'], kept: [{ id: 'k2', reason: 'events locked' }], offCalendar: [] },
    });
    // Nothing to delete is nothing to do.
    actions.remove.mockClear();
    expect(await live().removeAll([])).toEqual({ success: true, data: { removed: [], kept: [], offCalendar: [] } });
    expect(actions.remove).not.toHaveBeenCalled();
  });

  it('delete all deletes no row when no class came off the calendar', async () => {
    actions.remove.mockResolvedValue({ success: false, error: 'events locked' });
    const res = await live().removeAll(['k1', 'k2']);
    expect(client.log.filter((c) => c.op === 'delete')).toHaveLength(0);
    expect(res).toEqual({
      success: false,
      error: expect.any(String),
      data: { removed: [], kept: [{ id: 'k1', reason: 'events locked' }, { id: 'k2', reason: 'events locked' }], offCalendar: [] },
    });
  });

  it('delete all, when the one calendar call throws, keeps every class, deletes no row and reports it', async () => {
    actions.remove.mockRejectedValue(new Error('network'));
    const res = await live().removeAll(['k1', 'k2']);
    expect(client.log.filter((c) => c.op === 'delete')).toHaveLength(0);
    expect(res).toEqual({
      success: false,
      error: expect.any(String),
      data: { removed: [], kept: [{ id: 'k1', reason: 'The calendar removal did not finish.' }, { id: 'k2', reason: 'The calendar removal did not finish.' }], offCalendar: [] },
    });
    expect(report).toHaveBeenCalled();
  });

  it('delete all keeps the class whose calendar part failed and deletes the ones that came off, from one calendar call', async () => {
    actions.remove.mockImplementation(async (id: string) => (id === 'k2' ? { success: false, error: 'events locked' } : { success: true }));
    const res = await live().removeAll(['k1', 'k2', 'k3']);
    expect(actions.remove.mock.calls.map((c) => c[0])).toEqual(['k1', 'k2', 'k3']);
    expect(res).toMatchObject({ success: false, data: { kept: [{ id: 'k2', reason: 'events locked' }] } });
  });

  it('delete all claims only what it can show is gone: a failed delete, a row a policy hid, and an unreadable check are not "deleted"; a row already gone is', async () => {
    actions.remove.mockResolvedValue({ success: true });
    // The delete failed: the read-back says which rows are still there, and only those are off the calendar but saved.
    client.answers['golf_player_classes.delete'] = { error: { message: 'gone wrong' } };
    client.answers['golf_player_classes.select'] = { data: [{ id: 'k2' }] };
    expect(await live().removeAll(['k1', 'k2'])).toMatchObject({ success: false, data: { removed: ['k1'], kept: [], offCalendar: ['k2'] } });
    expect(last('select').filters).toEqual(
      expect.arrayContaining([
        ['in', ['id', ['k1', 'k2']]],
        ['eq', ['player_id', 'p1']],
      ]),
    );
    // The delete returned one row of two (a policy hid the other): the other is not claimed.
    client.answers['golf_player_classes.delete'] = { data: [{ id: 'k1' }] };
    expect(await live().removeAll(['k1', 'k2'])).toMatchObject({ success: false, data: { removed: ['k1'], offCalendar: ['k2'] } });
    expect(last('select').filters).toEqual(expect.arrayContaining([['in', ['id', ['k2']]]]));
    // A Retry after the first attempt landed: nothing is returned and nothing is left, so both are gone and it is a success.
    client.answers['golf_player_classes.delete'] = { data: [] };
    client.answers['golf_player_classes.select'] = { data: [] };
    expect(await live().removeAll(['k1', 'k2'])).toEqual({ success: true, data: { removed: ['k1', 'k2'], kept: [], offCalendar: [] } });
    // The check can't be read: nothing is claimed (a Retry is safe).
    client.answers['golf_player_classes.select'] = { error: { message: 'timeout' } };
    expect(await live().removeAll(['k1', 'k2'])).toMatchObject({ success: false, data: { removed: [], offCalendar: ['k1', 'k2'] } });
    // A delete that throws (the connection dropped) is read the same way.
    client.answers['golf_player_classes.delete'] = () => {
      throw new Error('network');
    };
    client.answers['golf_player_classes.select'] = { data: [] };
    expect(await live().removeAll(['k1', 'k2'])).toEqual({ success: true, data: { removed: ['k1', 'k2'], kept: [], offCalendar: [] } });
    expect(report).toHaveBeenCalled();
  });

  it('the sync gets the class as the current importer sends it: the stored term, the caller’s zone and offset, and the start date when there is one', async () => {
    actions.sync.mockResolvedValue({ success: true });
    const cls = toChClasses([PREVIEW_CLASS_ROWS[0]!])[0]!;
    await live().sync({ ...cls, semester: null }, { semesterStartDate: '2026-10-19' });
    const [data, id, playerId, teamId] = actions.sync.mock.calls[0]!;
    expect(data).toMatchObject({
      id: cls.id,
      course_code: 'STAT 201',
      course_name: 'Probability and Statistics',
      instructor: 'Dr. L. Osei',
      days: ['T', 'Th'],
      start_time: '09:00',
      end_time: '10:15',
      location: 'Hanes Hall 120',
      building: 'Hanes Hall',
      room: '120',
      credits: 3,
      semester: 'Fall 2026',
      semesterStartDate: '2026-10-19',
      color: '#3B82F6',
      notes: '',
    });
    expect(data.timezone).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
    expect(data.timezoneOffset).toBe(new Date().getTimezoneOffset());
    expect([id, playerId, teamId]).toEqual([cls.id, 'p1', 't1']);
    expect(syncDataOf(cls, 'Fall 2026')).not.toHaveProperty('semesterStartDate');
    expect(syncDataOf({ ...cls, semester: 'Spring 2026' }, 'Fall 2026').semester).toBe('Spring 2026');
  });

  it('120610 a sync that fails, throws, or writes nothing for a class that has meetings is a failure; for an online class it is not', async () => {
    const cls = toChClasses([PREVIEW_CLASS_ROWS[0]!])[0]!;
    const online = { ...cls, days: [], start: null, end: null };
    actions.sync.mockResolvedValueOnce({ success: false, error: 'Could not determine semester dates' });
    expect(await live().sync(cls)).toEqual({ success: false, error: 'Could not determine semester dates' });
    actions.sync.mockRejectedValueOnce(new Error('network'));
    expect(await live().sync(cls)).toMatchObject({ success: false, error: expect.stringContaining('did not finish') });
    expect(report).toHaveBeenCalled();
    actions.sync.mockResolvedValueOnce({ success: true, noMeetings: true, noMeetingsReason: 'The term has no days left' });
    expect(await live().sync(cls)).toEqual({ success: false, error: 'The term has no days left' });
    // An online class has no time to put on the calendar: it is taken off it, not synced (a sync would default it to 08:00 to 09:00).
    actions.remove.mockResolvedValueOnce({ success: true });
    expect(await live().sync(online)).toEqual({ success: true });
    expect(actions.remove).toHaveBeenCalledWith(online.id);
    expect(actions.sync).toHaveBeenCalledTimes(3);
  });

  it('CH-12002 syncMany puts a schedule on the calendar in one call, takes a class with no time off it in one call, and answers per class in order', async () => {
    const [a, b] = toChClasses([PREVIEW_CLASS_ROWS[0]!, PREVIEW_CLASS_ROWS[1]!]);
    const online = { ...a!, id: 'online-1', days: [], start: null, end: null };
    actions.sync.mockImplementation(async (_data: unknown, id: string) => (id === b!.id ? { success: false, error: 'Could not determine semester dates' } : { success: true }));
    actions.remove.mockResolvedValue({ success: true });
    const res = await live().syncMany!([{ c: a!, opts: { semesterStartDate: '2026-10-19' } }, { c: online }, { c: b! }]);
    expect(res).toEqual([{ success: true }, { success: true }, { success: false, error: 'Could not determine semester dates' }]);
    // The timed classes went in one call each (the module's batch answers per class); the class with no time came off the calendar, never synced.
    expect(actions.sync.mock.calls.map((c) => c[1])).toEqual([a!.id, b!.id]);
    expect(actions.sync.mock.calls[0]![0]).toMatchObject({ course_code: a!.code, semesterStartDate: '2026-10-19' });
    expect(actions.sync.mock.calls[0]![2]).toBe('p1');
    expect(actions.remove.mock.calls.map((c) => c[0])).toEqual(['online-1']);
  });

  it('CH-12002 a list longer than one call takes goes in calls of that size, and every class still gets its own answer', async () => {
    const base = toChClasses([PREVIEW_CLASS_ROWS[0]!])[0]!;
    const many = Array.from({ length: 45 }, (_, i) => ({ c: { ...base, id: `m${i}` } }));
    actions.sync.mockResolvedValue({ success: true });
    actions.remove.mockResolvedValue({ success: true });
    const res = await live().syncMany!(many);
    expect(res).toHaveLength(45);
    expect(res.every((r) => r.success)).toBe(true);
    expect(actions.calls).toEqual([['sync', 20], ['sync', 20], ['sync', 5]]);
    actions.calls.length = 0;
    const ids = Array.from({ length: 90 }, (_, i) => `r${i}`);
    client.answers['golf_player_classes.delete'] = { data: ids.map((id) => ({ id })) };
    const gone = await live().removeAll(ids);
    expect(actions.calls).toEqual([['remove', 40], ['remove', 40], ['remove', 10]]);
    expect(gone).toMatchObject({ success: true, data: { removed: ids, kept: [] } });
  });

  it('CH-12002 syncMany reads a sync that wrote nothing for a class with meetings as a failure, and a call that throws fails every class and is reported', async () => {
    const cls = toChClasses([PREVIEW_CLASS_ROWS[0]!])[0]!;
    actions.sync.mockResolvedValueOnce({ success: true, noMeetings: true, noMeetingsReason: 'The term has no days left' });
    expect(await live().syncMany!([{ c: cls }])).toEqual([{ success: false, error: 'The term has no days left' }]);
    actions.sync.mockRejectedValue(new Error('network'));
    const res = await live().syncMany!([{ c: cls }, { c: { ...cls, id: 'x2' } }]);
    expect(res).toHaveLength(2);
    expect(res.every((r) => !r.success && /did not finish/.test(r.error ?? ''))).toBe(true);
    expect(report).toHaveBeenCalled();
  });

  it('CAL-C34 a class that ends before it starts is written by neither a save nor an import', async () => {
    const w = live();
    const bad = { ...toImportRow(PREVIEW_PARSED[0]!), start: '18:00', end: '08:45' };
    const refused = { success: false, error: 'GEOG 110 ends before it starts. Change its times and save again.' };
    expect(await w.importRows([toImportRow(PREVIEW_PARSED[1]!), bad])).toEqual(refused);
    expect(await w.save(bad, null, 'new-1')).toEqual(refused);
    expect(client.log).toHaveLength(0);
  });

  it('120515 an import skips what is already on the schedule, reads before it writes, and stops when it cannot read', async () => {
    const rows = PREVIEW_PARSED.map(toImportRow);
    client.answers['golf_player_classes.select'] = { data: [{ class_name: 'STAT 201 - Probability and Statistics', semester: 'Fall 2026', days: ['T', 'Th'], start_time: '09:00:00', end_time: '10:15:00' }] };
    client.answers['golf_player_classes.insert'] = (rec: Call) => ({
      data: (rec.args[0] as Array<{ class_name: string }>).map((r, i) => rowFor(`n${i}`, { ...inputOfRow(r), code: r.class_name.split(' - ')[0]! })),
    });
    const w = live();
    const res = await w.importRows(rows.map((r) => ({ ...r, semester: 'Fall 2026' })));
    const inserted = last('insert').args[0] as Array<{ class_name: string; semester: string; player_id: string; team_id: string }>;
    expect(inserted.map((r) => r.class_name)).toEqual(['GEOG 110 - Global Environmental Change', 'MATH 232 - Linear Algebra', 'ART 101 - Drawing', 'PHIL 150 - Ethics']);
    expect(inserted.every((r) => r.player_id === 'p1' && r.team_id === 't1' && r.semester === 'Fall 2026')).toBe(true);
    expect(res).toMatchObject({ success: true, data: { skipped: ['STAT 201 - Probability and Statistics'] } });
    client.log.length = 0;
    client.answers['golf_player_classes.select'] = { error: { message: 'read failed' } };
    expect(await w.importRows(rows)).toMatchObject({ success: false, error: expect.stringContaining('read failed') });
    expect(client.log.filter((c) => c.op === 'insert')).toHaveLength(0);
    client.answers['golf_player_classes.select'] = { data: rows.map((r) => ({ class_name: classNameOf(r.code, r.name), semester: 'Fall 2026', days: r.days, start_time: r.start || null, end_time: r.end || null })) };
    expect(await w.importRows(rows.map((r) => ({ ...r, semester: 'Fall 2026' })))).toMatchObject({ success: true, data: { rows: [], skipped: expect.any(Array) } });
    expect(client.log.filter((c) => c.op === 'insert')).toHaveLength(0);
    // The same class in another term is another class: it is imported.
    client.answers['golf_player_classes.select'] = { data: [{ class_name: 'STAT 201 - Probability and Statistics', semester: 'Spring 2026', days: ['T', 'Th'], start_time: '09:00:00', end_time: '10:15:00' }] };
    const other = await w.importRows(rows.filter((r) => r.code === 'STAT 201').map((r) => ({ ...r, semester: 'Fall 2026' })));
    expect(other).toMatchObject({ success: true, data: { skipped: [] } });
    expect(client.log.filter((c) => c.op === 'insert')).toHaveLength(1);
  });

  it('CH-12307 an import skips a class already saved with no term: the page reads it as the current term, so it is the same class; in next term it is not', async () => {
    const stat = PREVIEW_PARSED.filter((p) => p.course_code === 'STAT 201').map(toImportRow);
    client.answers['golf_player_classes.select'] = { data: [{ class_name: 'STAT 201 - Probability and Statistics', semester: null, days: ['T', 'Th'], start_time: '09:00:00', end_time: '10:15:00' }] };
    const w = live();
    const res = await w.importRows(stat.map((r) => ({ ...r, semester: 'Fall 2026' })));
    expect(res).toMatchObject({ success: true, data: { rows: [], skipped: ['STAT 201 - Probability and Statistics'] } });
    // The stored row it matched comes back, so a page that never saw it (a lost answer) can show and sync it.
    expect((res as { data?: { known?: Array<{ class_name: string }> } }).data?.known?.map((r) => r.class_name)).toEqual(['STAT 201 - Probability and Statistics']);
    expect(client.log.filter((c) => c.op === 'insert')).toHaveLength(0);
    // A blank term is no term.
    client.answers['golf_player_classes.select'] = { data: [{ class_name: 'STAT 201 - Probability and Statistics', semester: '  ', days: ['T', 'Th'], start_time: '09:00:00', end_time: '10:15:00' }] };
    expect(await w.importRows(stat.map((r) => ({ ...r, semester: 'Fall 2026' })))).toMatchObject({ data: { rows: [] } });
    expect(client.log.filter((c) => c.op === 'insert')).toHaveLength(0);
    // The current term is the page's, not next term's.
    await w.importRows(stat.map((r) => ({ ...r, semester: 'Spring 2027' })));
    expect(client.log.filter((c) => c.op === 'insert')).toHaveLength(1);
  });

  it('doc-61 the import goes through one locked database call when the function is applied, and shows what it saved, skipped and matched', async () => {
    const stat = PREVIEW_PARSED.filter((p) => p.course_code === 'STAT 201').map(toImportRow);
    const savedRow = rowFor('db1', { ...stat[0]!, semester: 'Fall 2026' }, {});
    client.answers['rpc.golf_import_player_classes'] = { data: { inserted: [savedRow], skipped: ['ART 101 - Drawing'], known: [rowFor('old', input({ code: 'ART 101', name: 'Drawing' }))] }, error: null };
    const res = await live().importRows(stat.map((r) => ({ ...r, semester: 'Fall 2026' })));
    expect(res).toMatchObject({ success: true, data: { rows: [{ id: 'db1' }], skipped: ['ART 101 - Drawing'], known: [{ id: 'old' }] } });
    // One call, no browser-side read or insert.
    expect(client.rpcLog).toHaveLength(1);
    expect(client.log.filter((c) => c.table === 'golf_player_classes')).toHaveLength(0);
    const { fn, args } = client.rpcLog[0]!;
    expect(fn).toBe('golf_import_player_classes');
    expect(args).toMatchObject({ p_player_id: 'p1', p_team_id: 't1', p_term: 'Fall 2026' });
    const sent = args.p_rows as Array<Record<string, unknown>>;
    expect(sent.length).toBe(stat.length);
    expect(sent[0]).toMatchObject({ semester: 'Fall 2026' });
    expect(JSON.parse(JSON.stringify(sent[0]))).not.toHaveProperty('player_id');
  });

  it('doc-61 a refused or failed database call is an error the page shows, not a silent second path that could double the schedule', async () => {
    const stat = PREVIEW_PARSED.filter((p) => p.course_code === 'STAT 201').map(toImportRow);
    client.answers['rpc.golf_import_player_classes'] = { data: null, error: { code: '42501', message: 'new row violates row-level security policy' } };
    client.answers['golf_player_classes.select'] = { data: [] };
    const res = await live().importRows(stat.map((r) => ({ ...r, semester: 'Fall 2026' })));
    expect(res).toMatchObject({ success: false, error: expect.stringContaining('row-level security') });
    expect(client.log.filter((c) => c.op === 'insert')).toHaveLength(0);
  });

  it('doc-61 while the function is not applied (PGRST202) the import uses its own read-then-insert path', async () => {
    const stat = PREVIEW_PARSED.filter((p) => p.course_code === 'STAT 201').map(toImportRow);
    client.answers['golf_player_classes.select'] = { data: [] };
    client.answers['golf_player_classes.insert'] = (rec: Call) => ({ data: (rec.args[0] as Array<{ class_name: string }>).map((r, i) => rowFor(`n${i}`, { ...inputOfRow(r), code: r.class_name.split(' - ')[0]! })) });
    const res = await live().importRows(stat.map((r) => ({ ...r, semester: 'Fall 2026' })));
    expect(res).toMatchObject({ success: true });
    expect(client.rpcLog).toHaveLength(1);
    expect(client.log.filter((c) => c.op === 'insert')).toHaveLength(1);
  });

  it('CH-12307 a schedule that lists a class twice saves it once, and names the repeat as skipped', async () => {
    const stat = PREVIEW_PARSED.filter((p) => p.course_code === 'STAT 201').map(toImportRow);
    client.answers['golf_player_classes.select'] = { data: [] };
    const w = live();
    const twice = [...stat, ...stat].map((r) => ({ ...r, semester: 'Fall 2026' }));
    const res = await w.importRows(twice);
    expect(res).toMatchObject({ success: true, data: { skipped: ['STAT 201 - Probability and Statistics'] } });
    const inserts = client.log.filter((c) => c.op === 'insert');
    expect(inserts).toHaveLength(1);
    expect((inserts[0]!.args![0] as unknown[]).length).toBe(stat.length);
  });

  it('121404 CH-12001 a class is inserted under the id the page made, and a retry after a lost answer reaches that row instead of adding a second copy', async () => {
    client.answers['golf_player_classes.insert'] = { data: saved };
    expect(await live().save(input(), null, 'id-77')).toMatchObject({ success: true, data: { row: { id: 'new-1' } } });
    expect(last('insert').args[0]).toMatchObject({ id: 'id-77', player_id: 'p1', team_id: 't1' });
    // The first attempt stored the row and its answer was lost: the same id now collides. That class is saved, so it is updated in place.
    client.log.length = 0;
    client.answers['golf_player_classes.insert'] = { error: { code: '23505', message: 'duplicate key value violates unique constraint "golf_player_classes_pkey"' } };
    client.answers['golf_player_classes.update'] = { data: [saved] };
    expect(await live().save(input({ room: '112' }), null, 'id-77')).toMatchObject({ success: true, data: { row: { id: 'new-1' } } });
    expect(client.log.filter((c) => c.op === 'insert')).toHaveLength(1);
    const upd = last('update');
    expect(upd.filters).toEqual(
      expect.arrayContaining([
        ['eq', ['id', 'id-77']],
        ['eq', ['player_id', 'p1']],
      ]),
    );
    expect(upd.args[0]).toMatchObject({ room: '112' });
    // The color the first attempt chose stays.
    expect(upd.args[0]).not.toHaveProperty('color');
    // Any other failure is still a failure, and a colliding row that is not the player's is not "saved".
    client.answers['golf_player_classes.insert'] = { error: { code: '42501', message: 'denied' } };
    expect(await live().save(input(), null, 'id-77')).toEqual({ success: false, error: 'denied' });
    client.answers['golf_player_classes.insert'] = { error: { code: '23505', message: 'duplicate key' } };
    client.answers['golf_player_classes.update'] = { data: [] };
    expect(await live().save(input(), null, 'id-77')).toMatchObject({ success: false, error: expect.stringContaining('Nothing was saved') });
  });

  it('CH-12001 a new row id is a version 4 UUID, made from the browser’s random source even where randomUUID is missing', () => {
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
    expect(newClassId()).toMatch(uuid);
    expect(newClassId()).not.toBe(newClassId());
    const real = globalThis.crypto;
    vi.stubGlobal('crypto', { getRandomValues: (a: Uint8Array) => real.getRandomValues(a) });
    try {
      expect(newClassId()).toMatch(uuid);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('121503 CH-12002 CH-12304 a class with days and no start or no end is taken off the calendar, not synced: the server would put it there from 08:00 to 09:00', async () => {
    const cls = toChClasses([PREVIEW_CLASS_ROWS[0]!])[0]!;
    actions.remove.mockResolvedValue({ success: true });
    for (const times of [
      { start: null, end: null },
      { start: '09:00', end: null },
      { start: null, end: '10:15' },
    ])
      expect(await live().sync({ ...cls, ...times })).toEqual({ success: true });
    expect(actions.sync).not.toHaveBeenCalled();
    expect(actions.remove.mock.calls).toEqual([[cls.id], [cls.id], [cls.id]]);
    // A removal that fails is a failed sync: the class is flagged and Retry tries again.
    actions.remove.mockResolvedValueOnce({ success: false, error: 'events locked' });
    expect(await live().sync({ ...cls, start: null, end: null })).toEqual({ success: false, error: 'events locked' });
    actions.remove.mockRejectedValueOnce(new Error('network'));
    expect(await live().sync({ ...cls, start: null, end: null })).toMatchObject({ success: false, error: expect.stringContaining('did not finish') });
    // With both times it is synced as before.
    actions.sync.mockResolvedValueOnce({ success: true });
    expect(await live().sync(cls)).toEqual({ success: true });
    expect(actions.sync).toHaveBeenCalledTimes(1);
  });

  it('a file is screened before anything is sent: type and size; and the vision action’s sentences pick the error view', () => {
    expect(screenFile({ name: 'a.png', type: 'image/png', size: 1000 })).toEqual({ ok: true, kind: 'image' });
    expect(screenFile({ name: 'IMG_1.HEIC', type: '', size: 1000 })).toEqual({ ok: true, kind: 'image' });
    expect(screenFile({ name: 'a.pdf', type: 'application/pdf', size: 1000 })).toEqual({ ok: true, kind: 'pdf' });
    expect(screenFile({ name: 'a.txt', type: 'text/plain', size: 1000 })).toEqual({ ok: true, kind: 'text' });
    expect(screenFile({ name: 'a.docx', type: 'application/msword', size: 1000 })).toEqual({ ok: false, kind: 'unsupported' });
    // A photo is downscaled before it is sent, so its size on disk is not refused (the current importer takes it); a PDF or TXT is.
    expect(screenFile({ name: 'a.png', type: 'image/png', size: 13 * 1024 * 1024 })).toEqual({ ok: true, kind: 'image' });
    expect(screenFile({ name: 'a.pdf', type: 'application/pdf', size: 13 * 1024 * 1024 })).toEqual({ ok: false, kind: 'tooLarge' });
    expect(classifyReadError("This doesn't look like a class schedule (it reads as: receipt).")).toBe('notSchedule');
    expect(classifyReadError('That image is too large to process. Please upload an image under 12MB.')).toBe('tooLarge');
    expect(classifyReadError('Unsupported image type. Please upload a PNG, JPG, or WebP screenshot.')).toBe('unsupported');
    expect(classifyReadError('The image reader timed out.')).toBe('fault');
    expect(classifyReadError(undefined)).toBe('none');
  });
});

/** An insert payload back to the input it came from, for the fake database's answer. */
function inputOfRow(r: { class_name: string; instructor?: string | null; days?: string[]; semester?: string | null }): ChClassInput {
  return { code: '', name: r.class_name, instructor: r.instructor ?? '', days: r.days ?? [], start: '', end: '', building: '', room: '', credits: null, semester: r.semester ?? '', notes: '' };
}

// ---------------------------------------------------------------------------
// On screen
// ---------------------------------------------------------------------------

describe('Classes, on screen', () => {
  it('CH-12801 the page is labelled "Classes", and every class is one button named for what it is and when it meets', () => {
    show();
    expect(screen.getByRole('heading', { level: 1, name: 'Classes' })).toBeTruthy();
    expect(screen.getByRole('main').getAttribute('aria-labelledby')).toBe('ch-cl-title');
    // What the read policy allows: the coach can read the class, teammates can't.
    expect(screen.getByText('What your coach sees')).toBeTruthy();
    expect(screen.getByText(/Your coaches can see your classes, when they meet and where\. Your teammates can’t\./)).toBeTruthy();
    expect(screen.getByText('Fall 2026 · Aug 20 – Dec 15')).toBeTruthy();
    expect(names()).toEqual(['Intermediate Macroeconomics', 'Writing in the Disciplines', 'Probability and Statistics', 'Corporate Finance', 'Golf Performance Lab']);
    expect(card(/^STAT 201 .*Probability and Statistics .*Tue, Thu 9:00–10:15 AM/)).toBeTruthy();
    expect(card(/^EXSS 188 .*Golf Performance Lab .*Fri 8:00–9:15 AM/)).toBeTruthy();
    const stat = card(/^STAT 201/);
    expect(within(stat).getByText('Dr. L. Osei')).toBeTruthy();
    expect(within(stat).getByText('Hanes Hall 120')).toBeTruthy();
    expect(within(stat).getByText('3 credits')).toBeTruthy();
  });

  it('CH-12802 each row’s day letters are hidden from screen readers, with the days the class meets filled', () => {
    show();
    const strip = card(/^STAT 201/).querySelector('.ch-cl-card__week')!;
    expect(strip.getAttribute('aria-hidden')).toBe('true');
    expect([...strip.children].map((d) => d.textContent)).toEqual(['M', 'T', 'W', 'T', 'F']);
    // Tuesday and Thursday are the days the class meets. Thursday is the Pinehurst qualifier's, so that meeting is marked.
    expect([...strip.children].map((d) => d.className.trim())).toEqual(['', 'is-on', '', 'is-on is-clash', '']);
  });
});

// ---------------------------------------------------------------------------
// The page's states
// ---------------------------------------------------------------------------

/** A button in the page header, not the sheets' footers. */
const headerButton = (name: string) => within(document.querySelector('.ch-cl-h') as HTMLElement).getByRole('button', { name });

describe('Classes, states', () => {

  it('CH-12201 a failed read is never drawn beside classes: with the error set the notice replaces the deck, and the head keeps its actions with no sync status', () => {
    show({ ...PREVIEW_CLASSES, classes: { list: PREVIEW_CLASSES.classes.list, error: true } });
    expect(code('CH-12201')).not.toBeNull();
    expect(document.querySelector('.ch-cl-deck')).toBeNull();
    const head = document.querySelector('.ch-cl-h__a') as HTMLElement;
    expect(within(head).getByRole('button', { name: 'Add class' })).toBeTruthy();
    expect(within(head).getByRole('button', { name: 'Import schedule' })).toBeTruthy();
    expect(head.textContent).not.toMatch(/calendar/i);
  });

  it('CH-12303 CH-12304 an online class says it has no fixed meeting; times with no days say what is missing and that it is not on the calendar', () => {
    show(PREVIEW_CLASSES_MIXED);
    const online = card(/^CSCI 110/);
    // Named by its face (PMAC-07: Voice Control): no aria-label, its code first, then its name and its no-fixed-meeting line.
    expect(online.hasAttribute('aria-label')).toBe(false);
    expectLabelInName(online, 'CSCI 110');
    expect(accessibleName(online)).toMatch(/^CSCI 110 .*Intro to Programming .*No fixed meeting\./);
    expect(within(online).getByText('Online or arranged. No fixed meeting.').getAttribute('data-ch-code')).toBe('CH-12303');
    expect(online.querySelector('.ch-cl-card__week')).toBeNull();
    const noDays = card(/^ART 101/);
    expect(within(noDays).getByText('Add the days this class meets.')).toBeTruthy();
    const flag = noDays.querySelector('[data-ch-code="CH-12304"]')!;
    expect(flag.textContent).toBe('No meeting days, not on your calendar');
    expect(flag.getAttribute('title')).toMatch(/Times are set but no days/);
    expect(online.querySelector('[data-ch-code="CH-12304"]')).toBeNull();
  });

  it('every control goes somewhere: the header\u2019s Add class opens the sheet, and a binder only ever opens its class', async () => {
    const user = userEvent.setup();
    show();
    await user.click(headerButton('Add class'));
    expect(await screen.findByRole('dialog', { name: 'Add a class' })).toBeTruthy();
    // What the page links to is the team's own days: an event or a day on the Calendar, or a trip in Team Hub.
    const links = [...document.querySelectorAll('a[href]')].map((a) => a.getAttribute('href'));
    expect(links.length).toBeGreaterThan(0);
    for (const href of links) expect(href).toMatch(/^\/golf\/dashboard\/(calendar\?|team-hub)/);
    expect(document.querySelectorAll('.ch-cl-deck a[href]')).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// Add, edit and remove
// ---------------------------------------------------------------------------

const STAT_ID = 'c0000000-0000-4000-8000-000000000001';
const sheet = () => screen.getByRole('dialog', { name: /^(Add a class|Edit class)$/ });
// An optional field's label ends in its Optional tag ("Room Optional"), which is part of its name.
const field = (label: string) => within(sheet()).getByLabelText(new RegExp(`^${label}( Optional)?$`)) as HTMLInputElement;
const setField = (label: string, value: string) => fireEvent.change(field(label), { target: { value } });
const day = (d: string) => within(sheet()).getByRole('button', { name: d });
const submitForm = (user: ReturnType<typeof userEvent.setup>) => user.click(within(sheet()).getByRole('button', { name: /^(Add class|Save changes)$/ }));
/** The Add sheet, filled in as the board's example: GEOG 110, Monday and Wednesday. */
async function fillGeog(user: ReturnType<typeof userEvent.setup>) {
  await user.click(headerButton('Add class'));
  await screen.findByRole('dialog', { name: 'Add a class' });
  setField('Course code', 'geog 110');
  setField('Course name', 'Global Environmental Change');
  setField('Credits', '3');
  // Out of order on purpose: the class is saved with its days in the week's order.
  await user.click(day('Wed'));
  await user.click(day('Mon'));
  setField('Starts', '15:30');
  setField('Ends', '16:45');
}
const ORDER_WITH_GEOG = ['Intermediate Macroeconomics', 'Writing in the Disciplines', 'Global Environmental Change', 'Probability and Statistics', 'Corporate Finance', 'Golf Performance Lab'];
const failing = <T,>(first: T, then: (...a: never[]) => unknown) =>
  vi
    .fn()
    .mockResolvedValueOnce(first)
    .mockImplementation(then as never);

describe('Classes, add and edit', () => {

  it('CH-12804 a refused save says what is wrong beside the field, marks it invalid, and moves focus to the first one; nothing is sent', async () => {
    const user = userEvent.setup();
    const w = show();
    await user.click(headerButton('Add class'));
    await submitForm(user);
    expect(w.save).not.toHaveBeenCalled();
    await expectCode('CH-12101', /^Add the course code, for example STAT 201\.$/);
    await expectCode('CH-12102', /^Add the course name\.$/);
    const codeBox = field('Course code');
    expect(codeBox.getAttribute('aria-invalid')).toBe('true');
    expect(codeBox.getAttribute('aria-describedby')).toBe(code('CH-12101')!.id);
    expect(code('CH-12101')!.getAttribute('role')).toBe('alert');
    expect(document.activeElement).toBe(codeBox);
    // Once refused, each field answers as it is fixed.
    setField('Course code', 'GEOG 110');
    await waitFor(() => expect(code('CH-12101')).toBeNull());
    expect(code('CH-12102')).not.toBeNull();
    expect(field('Course code').getAttribute('aria-invalid')).toBeNull();
  });

  it('CH-12104 CH-12105 CH-12106 the times are both or neither and end after they start, and the credits are a whole number', async () => {
    const user = userEvent.setup();
    const w = show();
    await user.click(headerButton('Add class'));
    setField('Course code', 'GEOG 110');
    setField('Course name', 'Global Environmental Change');
    setField('Starts', '10:00');
    await submitForm(user);
    await expectCode('CH-12105', /^Add both a start and an end time, or leave both empty\.$/);
    expect(document.activeElement).toBe(field('Starts'));
    setField('Ends', '09:00');
    await expectCode('CH-12104', /^Ends must be after it starts\.$/);
    expect(code('CH-12105')).toBeNull();
    setField('Ends', '11:00');
    setField('Credits', 'three');
    await expectCode('CH-12106', /^Credits is a whole number from 0 to 12\.$/);
    expect(field('Credits').getAttribute('aria-invalid')).toBe('true');
    await submitForm(user);
    expect(w.save).not.toHaveBeenCalled();
  });

  it('CH-12107 CH-12108 a class at exactly another’s days and times is refused; one that only overlaps is warned about and saves', async () => {
    const user = userEvent.setup();
    const w = show();
    await user.click(headerButton('Add class'));
    setField('Course code', 'MATH 232');
    setField('Course name', 'Linear Algebra');
    await user.click(day('Tue'));
    await user.click(day('Thu'));
    setField('Starts', '09:00');
    setField('Ends', '10:15');
    await submitForm(user);
    await expectCode('CH-12107', /STAT 201 already meets at exactly this time\. Change the days or times, or edit that class\./);
    expect(document.activeElement).toBe(within(sheet()).getByRole('group', { name: 'Days' }));
    expect(w.save).not.toHaveBeenCalled();
    expect(code('CH-12108')).toBeNull();
    setField('Ends', '10:30');
    await waitFor(() => expect(code('CH-12107')).toBeNull());
    await expectCode('CH-12108', /Overlaps another class.*STAT 201 on Tue, Thu\./);
    await submitForm(user);
    await waitFor(() => expect(w.save).toHaveBeenCalledTimes(1));
  });

  it('CH-12502 a form with changes asks before it is thrown away, and keeps what was typed if the answer is to keep editing; an untouched form just closes', async () => {
    const user = userEvent.setup();
    const w = show();
    await user.click(headerButton('Add class'));
    await user.click(within(sheet()).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.queryByRole('dialog', { name: 'Discard your changes?' })).toBeNull();

    await user.click(headerButton('Add class'));
    setField('Course code', 'MATH 232');
    await user.click(within(sheet()).getByRole('button', { name: 'Cancel' }));
    await expectCode('CH-12502', /Discard your changes\?.*What you typed here isn’t saved\./);
    expect(screen.queryByRole('dialog', { name: 'Add a class' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Keep editing' }));
    expect(await screen.findByRole('dialog', { name: 'Add a class' })).toBeTruthy();
    expect(field('Course code').value).toBe('MATH 232');
    hapticSpy.mockClear();
    await user.click(within(sheet()).getByRole('button', { name: 'Cancel' }));
    await user.click(await screen.findByRole('button', { name: 'Discard' }));
    expect(hapticSpy).toHaveBeenCalledWith('warning');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(w.save).not.toHaveBeenCalled();
    // The next time it opens it is blank again.
    await user.click(headerButton('Add class'));
    expect(field('Course code').value).toBe('');
  });

  it('CH-12703 choosing a day is a selection tap, and days come off as they go on', async () => {
    const user = userEvent.setup();
    show();
    await user.click(headerButton('Add class'));
    hapticSpy.mockClear();
    await user.click(day('Fri'));
    expect(day('Fri').getAttribute('aria-pressed')).toBe('true');
    await user.click(day('Fri'));
    expect(day('Fri').getAttribute('aria-pressed')).toBe('false');
    expect(hapticSpy.mock.calls.map((c) => c[0])).toEqual(['select', 'select']);
  });
});

describe('Classes, writes that fail', () => {
  it('121201 121401 CH-12001 a save that fails says so in the sheet, keeps what was typed, sends nothing to the calendar, and Retry saves it', async () => {
    const user = userEvent.setup();
    const base = fakeWrites();
    // A reason no one should read: the hint takes its place.
    const save = failing({ success: false, error: 'new row violates row-level security policy' }, (input: ChClassInput, editing: ChClass | null, id: string) => base.save(input, editing, id));
    const w = show(PREVIEW_CLASSES, { save });
    await fillGeog(user);
    await submitForm(user);
    await expectCode('CH-12001', /Couldn’t add GEOG 110.*Nothing was changed\. Try again\./);
    expect(hapticSpy).toHaveBeenCalledWith('error');
    // The toast is in the open sheet, so Retry is where the person is looking.
    expect(sheet().contains(code('CH-12001'))).toBe(true);
    expect(field('Course name').value).toBe('Global Environmental Change');
    expect(names()).toHaveLength(5);
    expect(w.sync).not.toHaveBeenCalled();
    await user.click(within(code('CH-12001') as HTMLElement).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(names()).toEqual(ORDER_WITH_GEOG));
    expect(save).toHaveBeenCalledTimes(2);
    expect(save.mock.calls[1]![0]).toEqual(save.mock.calls[0]![0]);
    await waitFor(() => expect(w.sync).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('CH-12002 a class that saved but did not reach the calendar is kept and flagged, and Retry syncs it without saving it a second time', async () => {
    const user = userEvent.setup();
    const sync = failing({ success: false, error: 'Could not determine semester dates' }, () => Promise.resolve({ success: true }));
    const w = show(PREVIEW_CLASSES, { sync });
    await fillGeog(user);
    await submitForm(user);
    await expectCode('CH-12002', /GEOG 110 is saved, but not on your calendar.*GEOG 110: Could not determine semester dates\. Try again\./);
    // The save itself worked and says so; only the calendar failed, so there is no "couldn't add" toast.
    expect(screen.getByText('Class added')).toBeTruthy();
    expect(code('CH-12001')).toBeNull();
    expect(names()).toEqual(ORDER_WITH_GEOG);
    expect(w.save).toHaveBeenCalledTimes(1);
    expect(within(card(/^GEOG 110/)).getByText('Not on your calendar')).toBeTruthy();
    expect(document.querySelector('.ch-cl-sync.is-failed')!.textContent).toContain('1 class is not on your calendar');
    await user.click(within(code('CH-12002') as HTMLElement).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(sync).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(within(card(/^GEOG 110/)).queryByText('Not on your calendar')).toBeNull());
    expect(document.querySelector('.ch-cl-sync')).toBeNull();
    // The class was never inserted again.
    expect(w.save).toHaveBeenCalledTimes(1);
    expect(sync.mock.calls[1]![0]).toMatchObject({ id: 'n1' });
  });

  it('CH-12403 while a class goes on the calendar the header says so, and says nothing once it has', async () => {
    const user = userEvent.setup();
    let finish: (v: { success: boolean }) => void = () => {};
    const sync = vi.fn(() => new Promise<{ success: boolean }>((r) => (finish = r)));
    show(PREVIEW_CLASSES, { sync });
    await fillGeog(user);
    await submitForm(user);
    await expectCode('CH-12403', /Adding to your calendar…/);
    expect(code('CH-12403')!.getAttribute('role')).toBe('status');
    await act(async () => finish({ success: true }));
    await waitFor(() => expect(code('CH-12403')).toBeNull());
  });
});

/** A page with STAT 201 alone. */
const page1 = (): ChClassesPage => ({ ...PREVIEW_CLASSES, classes: { list: PREVIEW_CLASSES.classes.list.filter((c) => c.code === 'STAT 201'), error: false } });

// ---------------------------------------------------------------------------
// Delete all classes
// ---------------------------------------------------------------------------

describe('Classes, the redesigned screens: removing a class, sections that fail, and what a binder shows', () => {
  const STAT = /^STAT 201/;
  const sheetOf = () => screen.findByRole('dialog', { name: 'STAT 201' });
  const removeQuestion = () => screen.getByRole('dialog', { name: 'Remove this class?' });
  /** Open STAT 201's sheet and press Remove, which asks. */
  async function askRemove(user: ReturnType<typeof userEvent.setup>) {
    await user.click(card(STAT));
    await user.click(within(await sheetOf()).getByRole('button', { name: 'Remove' }));
    return removeQuestion();
  }

  it('CH-12501 Remove asks first: it names the class and what it comes off, and Keep it sends nothing and keeps the binder', async () => {
    const user = userEvent.setup();
    const w = show();
    const q = await askRemove(user);
    await expectCode('CH-12501');
    expect(q.textContent).toMatch(/STAT 201 comes off your schedule and your calendar\. This can’t be undone\./);
    // The destructive answer is the real danger button; the safe one is not.
    expect(within(q).getByRole('button', { name: 'Remove class' }).className).toMatch(/ch-btn--danger/);
    await user.click(within(q).getByRole('button', { name: 'Keep it' }));
    expect(w.remove).not.toHaveBeenCalled();
    expect(names()).toContain('Probability and Statistics');
  });

  it('120901 a class that is removed leaves the deck, says "STAT 201 removed" once, and lands with one warning tap (a confirmed destructive write, Article XX)', async () => {
    const user = userEvent.setup();
    const w = show();
    const q = await askRemove(user);
    hapticSpy.mockClear();
    await user.click(within(q).getByRole('button', { name: 'Remove class' }));
    expect(await screen.findByText('STAT 201 removed')).toBeTruthy();
    expect(w.remove).toHaveBeenCalledTimes(1);
    expect(names()).not.toContain('Probability and Statistics');
    expect(hapticSpy.mock.calls.filter((c) => c[0] === 'warning')).toHaveLength(1);
  });

  it('CH-12003 a removal that fails says so, keeps the class and the question, and Retry on the notice removes it', async () => {
    const user = userEvent.setup();
    const w = show(PREVIEW_CLASSES, { remove: vi.fn(async () => ({ success: false })) });
    const q = await askRemove(user);
    await user.click(within(q).getByRole('button', { name: 'Remove class' }));
    await expectCode('CH-12003', /Couldn’t remove STAT 201/);
    expect(removeQuestion().hasAttribute('open')).toBe(true);
    expect(names()).toContain('Probability and Statistics');
    expect(hapticSpy).toHaveBeenCalledWith('error');
    expect(screen.queryByText('STAT 201 removed')).toBeNull();

    w.remove.mockResolvedValue({ success: true });
    await user.click(within(code('CH-12003') as HTMLElement).getByRole('button', { name: /Retry|Try again/ }));
    expect(await screen.findByText('STAT 201 removed')).toBeTruthy();
    expect(w.remove).toHaveBeenCalledTimes(2);
    expect(names()).not.toContain('Probability and Statistics');
  });

  it('120703 offline, a removal is refused before anything is sent and the class stays', async () => {
    const user = userEvent.setup();
    const line = vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false);
    try {
      const w = show();
      const q = await askRemove(user);
      await user.click(within(q).getByRole('button', { name: 'Remove class' }));
      await expectCode('CH-1903');
      expect(w.remove).not.toHaveBeenCalled();
      expect(names()).toContain('Probability and Statistics');
    } finally {
      line.mockRestore();
    }
  });

  it('120102 a binder is drawn from the class itself: its department and number, credits, name, professor, the days it meets, its hours, and its room', () => {
    show();
    const b = card(STAT);
    expect(b.querySelector('.ch-cl-card__code b')?.textContent).toBe('STAT');
    expect(b.querySelector('.ch-cl-card__code')?.textContent).toBe('STAT 201');
    expect(b.querySelector('.ch-cl-card__cr')?.textContent).toBe('3 credits');
    expect(b.querySelector('.ch-cl-card__name')?.textContent).toBe('Probability and Statistics');
    expect(b.querySelector('.ch-cl-card__prof')?.textContent).toBe('Dr. L. Osei');
    const tiles = [...b.querySelectorAll('.ch-cl-card__week > em')];
    expect(tiles.map((t) => t.textContent).join('')).toBe('MTWTF');
    // It meets Tuesday and Thursday: two filled letters, three plain.
    expect(tiles.map((t) => t.classList.contains('is-on'))).toEqual([false, true, false, true, false]);
    expect(within(b).getByText(/^Tue, Thu/).parentElement!.textContent).toMatch(/9:00–10:15 AM/);
    expect(b.querySelector('.ch-cl-card__loc')?.textContent).toBe('Hanes Hall 120');
    // The week is drawing; the binder's name says when it meets.
    expect(b.querySelector('.ch-cl-card__week')?.getAttribute('aria-hidden')).toBe('true');
    expect(b.hasAttribute('aria-label')).toBe(false);
    expectLabelInName(b, 'STAT 201');
    expect(accessibleName(b)).toMatch(/^STAT 201 .*Probability and Statistics Dr\. L\. Osei .*9:00/);
  });

  it('120103 a class\u2019s sheet shows where and when it meets and who teaches it, and its two keys are Remove and Edit class', async () => {
    const user = userEvent.setup();
    show();
    await user.click(card(STAT));
    const sheet = await sheetOf();
    expect(sheet.textContent).toMatch(/Probability and Statistics/);
    expect(sheet.textContent).toMatch(/Dr\. L\. Osei/);
    expect(sheet.textContent).toMatch(/Hanes Hall 120/);
    expect(sheet.textContent).toMatch(/9:00/);
    expect(sheet.textContent).toMatch(/This week/);
    expect(within(sheet).getByRole('button', { name: 'Edit class' })).toBeTruthy();
    expect(within(sheet).getByRole('button', { name: 'Remove' })).toBeTruthy();
  });

  it('120407 the first-run page shows only when the read answered with no classes; a read that failed says so instead and never offers Import as a first step', () => {
    const first = render(
      <LazyMotion features={domAnimation}>
        <ToastProvider>
          <div className="ch-root" data-ui="clubhouse">
            <ClassesView data={PREVIEW_CLASSES_EMPTY} writes={fakeWrites()} />
          </div>
        </ToastProvider>
      </LazyMotion>,
    );
    expect(code('CH-12301')).not.toBeNull();
    expect(code('CH-12201')).toBeNull();
    first.unmount();
    show(PREVIEW_CLASSES_FAILED);
    expect(code('CH-12201')).not.toBeNull();
    expect(code('CH-12301')).toBeNull();
    expect(screen.queryByText('No classes yet')).toBeNull();
  });

  it('121403 Try again on the failed classes read asks the server for the whole page again', async () => {
    const user = userEvent.setup();
    show(PREVIEW_CLASSES_FAILED);
    await user.click(within(code('CH-12201') as HTMLElement).getByRole('button', { name: 'Try again' }));
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it('CH-12203 a section that crashes while drawing says which one and offers Try again; the rest of the page still draws', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      // A class whose days are not a list cannot be drawn as a binder: the deck fails inside its own boundary.
      const broken = { ...PREVIEW_CLASSES, classes: { ...PREVIEW_CLASSES.classes, list: PREVIEW_CLASSES.classes.list.map((c, i) => (i === 0 ? { ...c, instructor: { toString() { throw new Error('boom'); } } as unknown as string } : c)) } };
      show(broken);
      await expectCode('CH-12203', /couldn’t be shown/);
      expect(code('CH-12203')!.textContent).toMatch(/The rest of the page is fine/);
      expect(within(code('CH-12203') as HTMLElement).getByRole('button', { name: 'Try again' })).toBeTruthy();
      // The term card is its own section and is still there.
      expect(document.querySelector('.ch-cl-term')).not.toBeNull();
    } finally {
      quiet.mockRestore();
    }
  });
});

describe('Classes, the phone page (121901) and a day with no class (CH-12308)', () => {
  const realMatchMedia = window.matchMedia;
  beforeEach(() => {
    window.matchMedia = ((q: string) => ({
      matches: q === '(max-width: 820px), (max-height: 500px) and (pointer: coarse)',
      media: q,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    })) as never;
  });
  afterEach(() => {
    window.matchMedia = realMatchMedia;
  });

  it('121901 on a phone Classes is the phone build: the term card, Today, then the binders one to a row under Your classes; the header\u2019s desktop keys are not drawn', () => {
    show();
    expect(document.querySelector('main.ch-cl')?.classList.contains('is-phone')).toBe(true);
    expect(document.querySelector('.ch-cl-term')?.classList.contains('is-desk')).toBe(false);
    expect(screen.queryByRole('button', { name: 'Import schedule' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add class' })).toBeNull();
    // No side column on a phone: the sections come one after another.
    expect(document.querySelector('.ch-cl-dgrid')).toBeNull();
    const order = [...document.querySelectorAll('.ch-cl-term, .ch-tile, .ch-cl-yours')].map((n) => (n.classList.contains('ch-cl-term') ? 'term' : n.classList.contains('ch-cl-yours') ? 'yours' : (n.querySelector('.ch-tile__title')?.textContent ?? 'card')));
    expect(order.indexOf('term')).toBe(0);
    expect(order.indexOf('Today')).toBeGreaterThan(0);
    expect(order.indexOf('yours')).toBeGreaterThan(order.indexOf('Today'));
    expect(screen.getByRole('heading', { level: 2, name: /^Your classes/ })).toBeTruthy();
    expect(names().length).toBe(PREVIEW_CLASSES.classes.list.length);
  });

  it('CAL-C81 on a phone the import sheet asks for the schedule in words a finger can do: nothing to drop', async () => {
    const user = userEvent.setup();
    show(PREVIEW_CLASSES_EMPTY);
    await user.click(screen.getByRole('button', { name: 'Import schedule' }));
    expect(await screen.findByRole('button', { name: /^Add your schedule/ })).toBeTruthy();
    expect(screen.queryByText(/Drop your/)).toBeNull();
  });

  it('CH-12308 a day with no class says "No classes today", names the next class day, draws that day from 7 to 5 and lists its classes, each opening its class', async () => {
    const user = userEvent.setup();
    // Saturday of the fixture's week: nothing meets, and Monday is the next class day.
    const sat = PREVIEW_CLASSES.week.dates[PREVIEW_CLASSES.week.dates.length - 2] ?? PREVIEW_CLASSES.week.dates[5]!;
    show({ ...PREVIEW_CLASSES, todayIso: sat } as ChClassesPage);
    await expectCode('CH-12308', /No classes today/);
    // The next class day has its own heading, so its classes never read as today's (RD-024 I-20).
    expect(screen.getByRole('heading', { level: 3, name: /^Next: Monday/ })).toBeTruthy();
    expect(within(document.querySelector('.ch-cl-next') as HTMLElement).getByRole('img', { name: 'Monday from 7 AM to 5 PM' })).toBeTruthy();
    const rows = [...document.querySelectorAll('[data-ch-class-row]')] as HTMLElement[];
    expect(rows.length).toBeGreaterThan(0);
    await user.click(rows[0]!);
    expect((await screen.findAllByRole('dialog')).some((d) => d.hasAttribute('open'))).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// This term and the others (CAL-C73, CAL-C74, CAL-C75)
// ---------------------------------------------------------------------------

describe('Classes, one term at a time', () => {
  const at = (n: number, semester: string, over: Partial<ChClass> = {}): ChClass => ({
    ...PREVIEW_CLASSES.classes.list[0]!,
    id: `c0000000-0000-4000-8000-0000000001${String(n).padStart(2, '0')}`,
    code: `TST ${n}`,
    name: `Course ${n}`,
    days: [['M', 'T', 'W', 'Th'][n % 4]!],
    semester,
    ...over,
  });
  const terms = (list: ChClass[]): ChClassesPage => ({ ...PREVIEW_CLASSES, classes: { list, error: false }, week: { ...PREVIEW_CLASSES.week, events: [] }, offCalendar: [] });
  const four = (from: number, semester: string) => [0, 1, 2, 3].map((i) => at(from + i, semester));
  const deckHeading = () => screen.getByRole('heading', { level: 2, name: /^Your classes/ }).textContent;

  it('CAL-C74 four classes this term and four from an earlier one: the heading reads 4, and the others wait under "Past terms, 4 classes"', async () => {
    const user = userEvent.setup();
    show(terms([...four(0, 'Fall 2026'), ...four(10, 'Spring 2026')]));
    expect(deckHeading()).toBe('Your classes4');
    expect(names()).toEqual(['Course 0', 'Course 1', 'Course 2', 'Course 3']);
    const past = screen.getByRole('button', { name: 'Past terms, 4 classes' });
    expect(past.getAttribute('aria-expanded')).toBe('false');
    await user.click(past);
    expect(past.getAttribute('aria-expanded')).toBe('true');
    expect(names()).toHaveLength(8);
    await user.click(card(/^TST 12/));
    expect(await screen.findByRole('dialog', { name: /TST 12/ })).toBeTruthy();
  });

  it('CAL-C74 classes for a term still to come are shown, under "Later terms"', () => {
    show(terms([...four(0, 'Fall 2026'), at(20, 'Spring 2027')]));
    expect(deckHeading()).toBe('Your classes4');
    expect(screen.getByRole('button', { name: 'Later terms, 1 class' }).getAttribute('aria-expanded')).toBe('true');
    expect(names()).toContain('Course 20');
  });

  it('CAL-C74 a new term with nothing in it yet says so, and has no Delete all', () => {
    show(terms(four(10, 'Spring 2026')));
    expect(deckHeading()).toBe('Your classes0');
    expect(screen.getByText('No classes for Fall 2026 yet.').getAttribute('data-ch-code')).toBe('CH-12309');
    expect(screen.queryByRole('button', { name: 'More for your classes' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Past terms, 4 classes' })).toBeTruthy();
  });

  it('CAL-C74 CH-12503 Delete all covers this term only, and says the others stay', async () => {
    const user = userEvent.setup();
    const w = show(terms([...four(0, 'Fall 2026'), ...four(10, 'Spring 2026')]));
    await user.click(screen.getByRole('button', { name: 'More for your classes' }));
    await user.click(screen.getByRole('menuitem', { name: 'Delete all classes' }));
    await expectCode('CH-12503', /All 4 Fall 2026 classes come off your schedule and your calendar\. Your classes from other terms stay\. This can’t be undone\./);
    await user.click(within(screen.getByRole('dialog', { name: 'Delete all classes?' })).getByRole('button', { name: 'Delete all classes' }));
    await waitFor(() => expect(w.removeAll).toHaveBeenCalledTimes(1));
    expect(w.removeAll.mock.calls[0]![0]).toEqual(four(0, 'Fall 2026').map((c) => c.id));
    expect(await screen.findByRole('button', { name: 'Past terms, 4 classes' })).toBeTruthy();
  });

  it('CAL-C73 two classes under one practice are one overlap in both places, and so are doubled rows of one clash', () => {
    // Friday: still to come, on the Wednesday the page is read.
    const day = PREVIEW_CLASSES.week.dates[4]!;
    const practice = { id: 'e1', title: 'Practice', type: 'practice', startDate: day, startMin: 540, endDate: day, endMin: 720, allDay: false, where: null };
    const data = terms([at(1, 'Fall 2026', { days: ['F'], start: '09:00', end: '09:50' }), at(2, 'Fall 2026', { days: ['F'], start: '10:00', end: '10:50' })]);
    show({ ...data, week: { ...data.week, events: [practice] } });
    expect(screen.getByRole('button', { name: '1 overlap' })).toBeTruthy();
    expect(document.querySelector('#ch-cl-overlaps .ch-cl-chip')!.textContent).toBe('1 this week');
  });

  it('CAL-C75 a new class can meet on any day: all seven are offered, the weekend last', async () => {
    const user = userEvent.setup();
    show();
    await user.click(headerButton('Add class'));
    const days = within(await screen.findByRole('group', { name: 'Days' })).getAllByRole('button');
    expect(days.map((d) => d.textContent)).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
  });
});

describe('Classes, delete all', () => {
  const ALL_IDS = PREVIEW_CLASS_ROWS.map((r) => r.id).sort();
  const more = () => screen.queryByRole('button', { name: 'More for your classes' });
  /** The destructive row in Your classes' More menu (the dialog has a button of the same name). Opens the menu when it is shut. While a write runs the More key itself is off, so nothing in it can be picked. */
  const deleteAll = () => {
    if (!screen.queryByRole('menuitem', { name: 'Delete all classes' })) fireEvent.click(more()!);
    return screen.getByRole('menuitem', { name: 'Delete all classes' }) as HTMLButtonElement;
  };
  const question = () => screen.getByRole('dialog', { name: 'Delete all classes?' });
  const confirm = (user: ReturnType<typeof userEvent.setup>) => user.click(within(question()).getByRole('button', { name: /^(Delete all classes|Deleting…)$/ }));
  const answer = (over: Partial<ChRemoveAllData>, error = 'stopped'): { success: boolean; error: string; data: ChRemoveAllData } => ({ success: false, error, data: { removed: [], kept: [], offCalendar: [], ...over } });
  const idOf = (n: number) => `c0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

  it('CH-12503 CH-12704 Delete all classes warns first, asks how many go and what goes with them, and Keep them sends nothing', async () => {
    const user = userEvent.setup();
    const w = show();
    hapticSpy.mockClear();
    await user.click(deleteAll());
    expect(hapticSpy.mock.calls.map((c) => c[0])[0]).toBe('warning');
    await expectCode('CH-12503', /Delete all classes\?.*All 5 classes come off your schedule and your calendar\. This can’t be undone\./);
    await user.click(screen.getByRole('button', { name: 'Keep them' }));
    expect(w.removeAll).not.toHaveBeenCalled();
    expect(names()).toHaveLength(5);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('CH-12503 a yes deletes every class in one write, leaves the first-run page, says so, and the one haptic is the warning as the write lands (the question opened silently)', async () => {
    const user = userEvent.setup();
    const w = show();
    await user.click(deleteAll());
    hapticSpy.mockClear();
    await confirm(user);
    await waitFor(() => expect(w.removeAll).toHaveBeenCalledTimes(1));
    expect([...w.removeAll.mock.calls[0]![0]].sort()).toEqual(ALL_IDS);
    await expectCode('CH-12301');
    expect(await screen.findByText('All 5 classes deleted')).toBeTruthy();
    expect(hapticSpy.mock.calls.map((c) => c[0])).toEqual(['warning']);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(more()).toBeNull();
  });

  it('CH-12503 with classes from another term too, the question counts this term’s and says the others stay (CAL-C74)', async () => {
    const user = userEvent.setup();
    show(PREVIEW_CLASSES_MIXED);
    await user.click(deleteAll());
    await expectCode('CH-12503', /All 6 Fall 2026 classes come off your schedule and your calendar\. Your classes from other terms stay\. This can’t be undone\./);
  });

  it('CH-12503 with one class the question names it, and the done line says class', async () => {
    const user = userEvent.setup();
    const w = show(page1());
    await user.click(deleteAll());
    await expectCode('CH-12503', /STAT 201 comes off your schedule and your calendar\. This can’t be undone\./);
    await confirm(user);
    await waitFor(() => expect(w.removeAll).toHaveBeenCalledWith([STAT_ID]));
    expect(await screen.findByText('Class deleted')).toBeTruthy();
  });

  it('CH-12301 the control is not drawn with no classes', () => {
    show(PREVIEW_CLASSES_EMPTY);
    expect(more()).toBeNull();
  });

  it('CH-12201 the control is not drawn beside a schedule that did not load', () => {
    show(PREVIEW_CLASSES_FAILED);
    expect(more()).toBeNull();
  });

  it('CH-12503 while a delete runs the question says Deleting and cannot be closed or pressed again, and the control is off; while a calendar sync runs the control is off too', async () => {
    const user = userEvent.setup();
    const held = later<{ success: boolean; data: ChRemoveAllData }>();
    const w = show(PREVIEW_CLASSES, { removeAll: vi.fn(() => held.promise) });
    await user.click(deleteAll());
    await confirm(user);
    await waitFor(() => expect(within(question()).getByRole('button', { name: 'Deleting…' })).toBeTruthy());
    // A busy key stays focusable: aria-disabled, not the disabled attribute (component behaviour audit 2026-12-03, B1).
    expect((within(question()).getByRole('button', { name: 'Deleting…' }) as HTMLButtonElement).getAttribute('aria-disabled')).toBe('true');
    expect((within(question()).getByRole('button', { name: 'Keep them' }) as HTMLButtonElement).disabled).toBe(true);
    expect((more() as HTMLButtonElement).disabled).toBe(true);
    // Esc and the Close button leave it open: closing would hide a delete that is still going.
    fireEvent(question(), new Event('cancel', { cancelable: true }));
    await user.click(within(question()).getByRole('button', { name: 'Close' }));
    expect(question().hasAttribute('open')).toBe(true);
    expect(w.removeAll).toHaveBeenCalledTimes(1);
    await act(async () => held.resolve({ success: true, data: { removed: ALL_IDS, kept: [], offCalendar: [] } }));
    await expectCode('CH-12301');
  });

  it('CH-12403 the control is off while a class is being put on the calendar, and back when that lands', async () => {
    const user = userEvent.setup();
    const held = later<{ success: boolean }>();
    show(PREVIEW_CLASSES, { sync: vi.fn((c: ChClass) => (c.code === 'GEOG 110' ? held.promise : Promise.resolve({ success: true }))) });
    expect((more() as HTMLButtonElement).disabled).toBe(false);
    await fillGeog(user);
    await submitForm(user);
    await expectCode('CH-12403', /Adding to your calendar…/);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect((more() as HTMLButtonElement).disabled).toBe(true);
    await act(async () => held.resolve({ success: true }));
    await waitFor(() => expect((more() as HTMLButtonElement).disabled).toBe(false));
  });

  it('CH-12005 a delete where no class could be taken off the calendar keeps every class and the question, says so, and Retry deletes them', async () => {
    const user = userEvent.setup();
    const kept = ALL_IDS.map((id) => ({ id, reason: 'Failed to remove class from calendar: events locked' }));
    const removeAll = failing(answer({ kept }), async (ids: string[]) => ({ success: true, data: { removed: ids, kept: [], offCalendar: [] } }));
    show(PREVIEW_CLASSES, { removeAll });
    await user.click(deleteAll());
    await confirm(user);
    await expectCode('CH-12005', /Couldn’t delete your classes.*None of them could be taken off your calendar, so all 5 were kept: Failed to remove class from calendar: events locked\. Try again\./);
    expect(hapticSpy).toHaveBeenCalledWith('error');
    expect(names()).toHaveLength(5);
    expect(question()).toBeTruthy();
    expect(code('CH-12006')).toBeNull();
    await user.click(within(code('CH-12005') as HTMLElement).getByRole('button', { name: 'Try again' }));
    await expectCode('CH-12301');
    expect(removeAll).toHaveBeenCalledTimes(2);
    expect(removeAll.mock.calls[1]![0]).toEqual(removeAll.mock.calls[0]![0]);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('CH-12005 with one class the words are singular, and the reason is the calendar removal’s', async () => {
    const user = userEvent.setup();
    show(page1(), { removeAll: vi.fn(async () => answer({ kept: [{ id: STAT_ID, reason: 'events locked' }] })) });
    await user.click(deleteAll());
    await confirm(user);
    await expectCode('CH-12005', /Couldn’t delete your classes.*It couldn’t be taken off your calendar, so the class was kept: events locked\. Try again\./);
    expect(names()).toEqual(['Probability and Statistics']);
  });

  it('CH-12005 a delete that throws, or a connection that is gone, leaves the classes as they were and says nothing was deleted', async () => {
    const user = userEvent.setup();
    const removeAll = vi
      .fn()
      .mockRejectedValueOnce(new Error('network'))
      .mockImplementation(async (ids: string[]) => ({ success: true, data: { removed: ids, kept: [], offCalendar: [] } }));
    show(PREVIEW_CLASSES, { removeAll });
    await user.click(deleteAll());
    await confirm(user);
    await expectCode('CH-12005', /Couldn’t delete your classes.*Nothing was deleted\. Try again\./);
    expect(report).toHaveBeenCalled();
    expect(names()).toHaveLength(5);
    await user.click(within(code('CH-12005') as HTMLElement).getByRole('button', { name: 'Try again' }));
    await expectCode('CH-12301');
  });

  it('CH-12006 a delete that stops half-way removes what is gone, keeps the rest, flags the class that is off the calendar, says which is which, and Retry finishes it with the same classes', async () => {
    const user = userEvent.setup();
    // STAT 201, ECON 310 and BUSI 401 are gone; ENGL 105 stayed on the calendar; EXSS 188 came off it but is still saved.
    const half = answer({ removed: [idOf(1), idOf(2), idOf(3)], kept: [{ id: idOf(4), reason: 'events locked' }], offCalendar: [idOf(5)] });
    const removeAll = failing(half, async (ids: string[]) => ({ success: true, data: { removed: ids, kept: [], offCalendar: [] } }));
    show(PREVIEW_CLASSES, { removeAll });
    await user.click(deleteAll());
    await confirm(user);
    await expectCode(
      'CH-12006',
      /3 of 5 classes deleted.*ENGL 105 couldn’t be taken off your calendar, so it was kept\. EXSS 188 is off your calendar but still on your schedule\. Try again to finish\./,
    );
    expect(code('CH-12005')).toBeNull();
    expect(hapticSpy).toHaveBeenCalledWith('error');
    // The page shows what the server has: two classes, one of them flagged.
    expect(names()).toEqual(['Writing in the Disciplines', 'Golf Performance Lab']);
    expect(within(card(/^EXSS 188/)).getByText('Not on your calendar')).toBeTruthy();
    expect(within(card(/^ENGL 105/)).queryByText('Not on your calendar')).toBeNull();
    // The question stays, and counts what is left.
    expect(question().textContent).toContain('All 2 classes come off your schedule and your calendar');
    await user.click(within(code('CH-12006') as HTMLElement).getByRole('button', { name: 'Try again' }));
    await expectCode('CH-12301');
    // The Retry repeats the first attempt's classes: a class already gone is removed again harmlessly.
    expect(removeAll).toHaveBeenCalledTimes(2);
    expect([...removeAll.mock.calls[1]![0]].sort()).toEqual(ALL_IDS);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.querySelector('.ch-cl-sync')).toBeNull();
  });

  it('CH-12006 when every calendar part landed and no row could be deleted, the classes stay, flagged, and the words say so', async () => {
    const user = userEvent.setup();
    const removeAll = vi.fn(async () => answer({ offCalendar: ALL_IDS }));
    show(PREVIEW_CLASSES, { removeAll });
    await user.click(deleteAll());
    await confirm(user);
    await expectCode('CH-12006', /Couldn’t finish deleting your classes.*STAT 201, ECON 310, BUSI 401 and more are off your calendar but still on your schedule\. Try again to finish\./);
    expect(names()).toHaveLength(5);
    expect(document.querySelector('.ch-cl-sync.is-failed')!.textContent).toContain('5 classes are not on your calendar');
  });
});

// ---------------------------------------------------------------------------
// Import a schedule
// ---------------------------------------------------------------------------

/** PHIL 150 came with no days and no time (HIST 210 with no time): say so for each, and none holds the import. */
const answerArranged = async (user: ReturnType<typeof userEvent.setup>) => {
  for (;;) {
    const [next] = inSheet().queryAllByRole('button', { name: /is online or arranged$/ });
    if (!next) return;
    await user.click(next);
  }
};
const later = <T,>() => {
  let resolve: (v: T) => void = () => {};
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
};
const importSheet = () => screen.getByRole('dialog', { name: /^(Import schedule|Review your schedule|Schedule imported|Nothing new to import)$/ });
const inSheet = () => within(importSheet());
const fileInput = () => screen.getByLabelText('Choose a schedule file') as HTMLInputElement;
const chooseFile = (name: string, type: string, size = 1000) => {
  const file = new File(['x'], name, { type });
  Object.defineProperty(file, 'size', { value: size });
  fireEvent.change(fileInput(), { target: { files: [file] } });
  return file;
};
/** P012-B1: the review opens, then its rows arrive one a beat; this waits for the last of them ("Read 5 classes"). */
async function reviewArrived() {
  const dialog = await screen.findByRole('dialog', { name: 'Review your schedule' });
  await waitFor(() => expect(dialog.querySelector('.ch-cl-rv__line')?.textContent ?? '').toMatch(/^Read /));
  return dialog;
}

async function openImport(user: ReturnType<typeof userEvent.setup>) {
  await user.click(headerButton('Import schedule'));
  await screen.findByRole('dialog', { name: 'Import schedule' });
}
/** Pasted text, read by the page's own reader (a fake one in these tests). */
async function pasteAndRead(user: ReturnType<typeof userEvent.setup>, text = PREVIEW_SCHEDULE_TEXT) {
  await user.click(inSheet().getByRole('radio', { name: 'Paste text' }));
  fireEvent.change(inSheet().getByLabelText('Paste your schedule'), { target: { value: text } });
  await user.click(inSheet().getByRole('button', { name: 'Read schedule' }));
}
const reviewSummary = () => Object.fromEntries([...importSheet().querySelectorAll('.ch-cl-rv__sum > div')].map((d) => [d.querySelector('dt')!.textContent, d.querySelector('dd')!.textContent]));

describe('Classes, import', () => {
  it('CAL-C76 the review shows the line each class was read from, and a class read from a picture has none', async () => {
    const user = userEvent.setup();
    const from = 'ACCT 201 Financial Accounting MWF 10:00-10:50 Duke 208';
    show(undefined, { read: vi.fn(async () => ({ ok: true as const, rows: [{ ...PREVIEW_PARSED[0]!, source: from }, PREVIEW_PARSED[1]!].map(toImportRow), warnings: [] })) });
    await user.click(screen.getByRole('button', { name: 'Import schedule' }));
    await pasteAndRead(user);
    const found = await inSheet().findByRole('list', { name: 'Classes found' });
    await waitFor(() => expect(within(found).getAllByRole('listitem')).toHaveLength(2));
    expect(within(found).getByText(`From “${from}”`)).toBeTruthy();
    expect(within(found).getAllByText(/^From “/)).toHaveLength(1);
  });

  it('CH-8509 I-79 closing Import schedule with text pasted in asks first; with nothing pasted it just closes', async () => {
    const user = userEvent.setup();
    show(PREVIEW_CLASSES);
    await openImport(user);
    await user.click(inSheet().getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(document.querySelector('dialog[open]')).toBeNull());

    await openImport(user);
    await user.click(inSheet().getByRole('radio', { name: 'Paste text' }));
    fireEvent.change(inSheet().getByLabelText('Paste your schedule'), { target: { value: PREVIEW_SCHEDULE_TEXT } });
    const ask = () => screen.findByRole('dialog', { name: 'Discard your changes?' });
    await user.click(inSheet().getByRole('button', { name: 'Close' }));
    await user.click(within(await ask()).getByRole('button', { name: 'Keep editing' }));
    await screen.findByRole('dialog', { name: 'Import schedule' });
    expect((inSheet().getByLabelText('Paste your schedule') as HTMLTextAreaElement).value).toBe(PREVIEW_SCHEDULE_TEXT);
    await user.click(inSheet().getByRole('button', { name: 'Close' }));
    await user.click(within(await ask()).getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(document.querySelector('dialog[open]')).toBeNull());
  });

  it('P012-B1 the read shows its work: nothing for a quick read, then each row arrives, with a status line', async () => {
    const user = userEvent.setup();
    const answer = later<Awaited<ReturnType<ChClassesWrites['read']>>>();
    show(PREVIEW_CLASSES, { read: vi.fn(() => answer.promise) });
    await openImport(user);
    await pasteAndRead(user);
    // The first beat shows no reading state.
    expect(code('CH-12402')).toBeNull();
    await expectCode('CH-12402', /Reading your schedule/);
    await act(async () => answer.resolve({ ok: true, rows: PREVIEW_PARSED.map(toImportRow), warnings: [] }));
    const dialog = await reviewArrived();
    expect(dialog.querySelector('.ch-cl-rv__line')!.textContent).toBe('Read 5 classes · Fix 1 before you import');
    expect(dialog.querySelectorAll('.ch-cl-rv__r')).toHaveLength(5);
    // The one to fix, and STAT 201, which is on the schedule already.
    expect([...dialog.querySelectorAll('.ch-cl-rv__r em')].map((e) => e.textContent)).toEqual(['No days or time found.', 'Already on your schedule. It won’t be added again.']);
  });

  it('CH-12110 CH-12402 CH-12705 pasted text: nothing to read is refused; then it says it is reading, and the rows come back for review', async () => {
    const user = userEvent.setup();
    const answer = later<Awaited<ReturnType<ChClassesWrites['read']>>>();
    const w = show(PREVIEW_CLASSES, { read: vi.fn(() => answer.promise) });
    await openImport(user);
    expect(inSheet().getByText('Screenshot, upload or paste your class schedule')).toBeTruthy();
    hapticSpy.mockClear();
    await user.click(inSheet().getByRole('radio', { name: 'Paste text' }));
    expect(hapticSpy).toHaveBeenCalledWith('select');
    await user.click(inSheet().getByRole('button', { name: 'Read schedule' }));
    await expectCode('CH-12110', /^Paste your schedule text first\.$/);
    expect(inSheet().getByLabelText('Paste your schedule').getAttribute('aria-invalid')).toBe('true');
    expect(w.read).not.toHaveBeenCalled();
    fireEvent.change(inSheet().getByLabelText('Paste your schedule'), { target: { value: PREVIEW_SCHEDULE_TEXT } });
    expect(code('CH-12110')).toBeNull();
    await user.click(inSheet().getByRole('button', { name: 'Read schedule' }));
    await expectCode('CH-12402', /Reading your schedule….*Finding course codes, days, times and rooms/);
    expect(code('CH-12402')!.getAttribute('role')).toBe('status');
    expect(w.read).toHaveBeenCalledWith({ kind: 'text', text: PREVIEW_SCHEDULE_TEXT });
    await act(async () => answer.resolve({ ok: true, rows: PREVIEW_PARSED.map(toImportRow), warnings: ['One class had no room.'] }));
    expect(await reviewArrived()).toBeTruthy();
    expect(reviewSummary()).toEqual({ Classes: '5', Credits: '15', 'Days a week': '5', 'Need a look': '2' });
    expect(within(importSheet().querySelector('.ch-cl-clash') as HTMLElement).getByText('Worth a look')).toBeTruthy();
    const rows = [...importSheet().querySelectorAll('.ch-cl-rv__r')];
    // What holds the import comes first; the rest keep the schedule's order and carry no badge.
    expect(rows.map((r) => r.querySelector('.ch-cl-rv__b > b')!.textContent)).toEqual(['Ethics', 'Probability and Statistics', 'Global Environmental Change', 'Linear Algebra', 'Drawing']);
    expect(rows[2]!.querySelector('.ch-cl-rv__b > span')!.textContent).toBe('Mon, Wed · 3:30–4:45 PM · Carroll Hall 111');
    expect(rows[2]!.querySelector('em')).toBeNull();
    expect(rows[0]!.querySelector('.ch-cl-rv__b > span')!.textContent).toBe('No days · No time');
    expect(rows[0]!.querySelector('em')!.textContent).toBe('No days or time found.');
    expect(rows[0]!.className).toContain('is-check');
    expect(importSheet().textContent).not.toContain('Read clearly');
    // Nothing is saved until the person says so.
    expect(w.importRows).not.toHaveBeenCalled();
  });

  it('CAL-C33 CH-12115 the import waits for a class that can’t be saved as it is, and says so; “Online or arranged” is an answer', async () => {
    const user = userEvent.setup();
    const w = show();
    await openImport(user);
    await pasteAndRead(user);
    await reviewArrived();
    await expectCode('CH-12115', /^Read 5 classes · Fix 1 before you import$/);
    const go = inSheet().getByRole('button', { name: 'Import 4 classes' }) as HTMLButtonElement;
    expect(go.disabled).toBe(true);
    expect(document.getElementById(go.getAttribute('aria-describedby')!)).toBe(code('CH-12115'));
    await user.click(inSheet().getByRole('button', { name: 'PHIL 150 is online or arranged' }));
    expect(code('CH-12115')).toBeNull();
    expect(inSheet().getByText('Read 5 classes · 1 to check')).toBeTruthy();
    expect(inSheet().getByRole('button', { name: 'Edit PHIL 150, Online or arranged' })).toBeTruthy();
    expect((inSheet().getByRole('button', { name: 'Import 4 classes' }) as HTMLButtonElement).disabled).toBe(false);
    expect(w.importRows).not.toHaveBeenCalled();
  });

  it('CAL-C40 a class the load found off the calendar says so on arrival, with the Retry', () => {
    const d = PREVIEW_CLASSES;
    show({ ...d, offCalendar: [d.classes.list[0]!.id] });
    expect(screen.getByText('1 class is not on your calendar')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Retry sync' })).toBeTruthy();
  });

  it('CAL-C38 classes with no credits claim no total and draw no bar of shares', () => {
    const d = PREVIEW_CLASSES;
    const four = d.classes.list.slice(0, 4);
    const grow = () => [...document.querySelectorAll<HTMLElement>('.ch-cl-term__bar i')].map((i) => i.style.flexGrow);
    show({ ...d, classes: { ...d.classes, list: four.map((c) => ({ ...c, credits: null })) } });
    expect(document.querySelector('.ch-cl-term')!.textContent).not.toMatch(/credit/);
    expect(screen.getByRole('region', { name: /^Fall 2026,\s*Week 8/ }).textContent).not.toMatch(/credit/);
    expect(grow()).toEqual([]);
    cleanup();
    show({ ...d, classes: { ...d.classes, list: four.map((c, i) => ({ ...c, credits: i ? 3 : null })) } });
    expect(document.querySelector('.ch-cl-term')!.textContent).not.toMatch(/credit/);
    expect(grow()).toEqual([]);
    cleanup();
    show({ ...d, classes: { ...d.classes, list: four.map((c, i) => ({ ...c, credits: i ? 3 : 4 })) } });
    expect(grow()).toEqual(['4', '3', '3', '3']);
  });

  it('CAL-C37 a class’s times are offered every 5 minutes, and a usual length sets the end in one tap', async () => {
    const user = userEvent.setup();
    show();
    await openImport(user);
    await pasteAndRead(user);
    await reviewArrived();
    await user.click(inSheet().getByRole('button', { name: /^Edit PHIL 150/ }));
    const form = within(await screen.findByRole('dialog', { name: 'Edit class' }));
    expect(form.queryByRole('radiogroup', { name: 'Class length' })).toBeNull();
    await user.click(form.getAllByRole('button', { name: 'Pick a time' })[0]!);
    const times = within(await screen.findByRole('listbox', { name: 'Times' }));
    expect(times.getByRole('option', { name: '9:50 AM' })).toBeTruthy();
    expect(times.getByRole('option', { name: '9:55 AM' })).toBeTruthy();
    await user.keyboard('{Escape}');
    fireEvent.change(form.getByLabelText('Starts'), { target: { value: '09:50' } });
    const lengths = within(form.getByRole('radiogroup', { name: 'Class length' }));
    expect(lengths.getAllByRole('radio').map((b) => b.textContent)).toEqual(['50 min', '75 min', '110 min']);
    await user.click(lengths.getByRole('radio', { name: '75 min' }));
    expect(lengths.getByRole('radio', { name: '75 min' }).getAttribute('aria-checked')).toBe('true');
    expect(lengths.getByRole('radio', { name: '50 min' }).getAttribute('aria-checked')).toBe('false');
    expect((form.getByLabelText('Ends') as HTMLInputElement).value).toBe('11:05 AM');
  });

  it('CAL-C17 a row opens in the class form, one dialog at a time, and what is changed there is what is imported', async () => {
    const user = userEvent.setup();
    const w = show();
    await openImport(user);
    await pasteAndRead(user);
    await reviewArrived();
    await user.click(inSheet().getByRole('button', { name: /^Edit PHIL 150/ }));
    const form = await screen.findByRole('dialog', { name: 'Edit class' });
    expect(screen.queryByRole('dialog', { name: 'Review your schedule' })).toBeNull();
    fireEvent.change(within(form).getByLabelText('Course name'), { target: { value: 'Ethics and Society' } });
    await user.click(within(form).getByRole('button', { name: 'Fri' }));
    fireEvent.change(within(form).getByLabelText('Starts'), { target: { value: '09:00' } });
    await user.click(within(form).getByRole('radio', { name: '50 min' }));
    await user.click(within(form).getByRole('button', { name: 'Done' }));
    expect(await screen.findByRole('dialog', { name: 'Review your schedule' })).toBeTruthy();
    expect(w.save).not.toHaveBeenCalled();
    expect(inSheet().getByRole('button', { name: 'Edit PHIL 150, Fri · 9:00–9:50 AM' })).toBeTruthy();
    await user.click(inSheet().getByRole('button', { name: 'Import 4 classes' }));
    await screen.findByRole('dialog', { name: 'Schedule imported' });
    expect(w.importRows.mock.calls[0]![0].find((r: ChImportRow) => r.code === 'PHIL 150')).toMatchObject({ name: 'Ethics and Society', days: ['F'], start: '09:00', end: '09:50' });
  });

  it('CAL-C34 CH-12116 the review names the term and its dates; another one is picked once for every class, and a term that is over is said', async () => {
    const user = userEvent.setup();
    const w = show();
    await openImport(user);
    await pasteAndRead(user);
    await reviewArrived();
    const term = inSheet().getByLabelText('Term');
    expect(term.textContent).toContain('Fall 2026');
    expect(document.getElementById(term.getAttribute('aria-describedby')!)!.textContent).toMatch(/to Dec 15$/);
    expect(code('CH-12116')).toBeNull();
    await user.selectOptions(term, 'Spring 2027');
    await answerArranged(user);
    await user.click(inSheet().getByRole('button', { name: 'Import 5 classes' }));
    await screen.findByRole('dialog', { name: 'Schedule imported' });
    expect(new Set(w.importRows.mock.calls[0]![0].map((r: ChImportRow) => r.semester))).toEqual(new Set(['Spring 2027']));
  });

  it('CAL-C34 CH-12116 a schedule from a term that has ended asks whether it is the right one, and doesn’t hold the import', async () => {
    const user = userEvent.setup();
    show(PREVIEW_CLASSES, { read: vi.fn(async () => ({ ok: true as const, rows: [{ ...toImportRow(PREVIEW_PARSED[0]!), semester: 'Spring 2026' }], warnings: [] })) });
    await openImport(user);
    await pasteAndRead(user);
    await reviewArrived();
    await expectCode('CH-12116', /^Spring 2026 is over\. Is this the right term\?$/);
    expect((inSheet().getByRole('button', { name: 'Import 1 class' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('the review: a class can come off it and the button counts what is left; with none left there is nothing to import; Start over goes back', async () => {
    const user = userEvent.setup();
    show();
    await openImport(user);
    await pasteAndRead(user);
    await reviewArrived();
    expect(inSheet().getByRole('button', { name: 'Import 4 classes' })).toBeTruthy();
    await user.click(inSheet().getByRole('button', { name: 'Remove STAT 201' }));
    expect(inSheet().getByRole('button', { name: 'Import 4 classes' })).toBeTruthy();
    for (const c of ['GEOG 110', 'MATH 232', 'ART 101']) await user.click(inSheet().getByRole('button', { name: `Remove ${c}` }));
    expect(inSheet().getByRole('button', { name: 'Import 1 class' })).toBeTruthy();
    await user.click(inSheet().getByRole('button', { name: 'Remove PHIL 150' }));
    expect(inSheet().getByText('Every class was removed')).toBeTruthy();
    expect((inSheet().getByRole('button', { name: 'Import 0 classes' }) as HTMLButtonElement).disabled).toBe(true);
    await user.click(inSheet().getByRole('button', { name: 'Start over' }));
    expect(await screen.findByRole('dialog', { name: 'Import schedule' })).toBeTruthy();
  });

  it('CH-12504 Start over asks first once the review holds a few classes or one came off; Keep reviewing keeps it as it was', async () => {
    const user = userEvent.setup();
    show();
    await openImport(user);
    await pasteAndRead(user);
    await reviewArrived();
    await user.click(inSheet().getByRole('button', { name: 'Remove STAT 201' }));
    await user.click(inSheet().getByRole('button', { name: 'Start over' }));
    const ask = await screen.findByRole('dialog', { name: 'Start over?' });
    expect(ask.getAttribute('data-ch-code')).toBe('CH-12504');
    expect(within(ask).getByText('The 4 classes you reviewed are let go, and nothing is imported.')).toBeTruthy();
    // One dialog at a time: the review steps aside while it is asked.
    expect(screen.queryByRole('dialog', { name: 'Review your schedule' })).toBeNull();
    await user.click(within(ask).getByRole('button', { name: 'Keep reviewing' }));
    expect(await screen.findByRole('button', { name: 'Import 4 classes' })).toBeTruthy();
    await user.click(inSheet().getByRole('button', { name: 'Start over' }));
    await user.click(within(await screen.findByRole('dialog', { name: 'Start over?' })).getByRole('button', { name: 'Start over' }));
    expect(await screen.findByRole('dialog', { name: 'Import schedule' })).toBeTruthy();
  });

  it('CH-12109 an import saves the reviewed rows, puts each on the calendar from next Monday, and says how many, until when, and what overlaps the team', async () => {
    const user = userEvent.setup();
    const w = show();
    await openImport(user);
    await pasteAndRead(user);
    await reviewArrived();
    await user.click(inSheet().getByRole('button', { name: 'Remove STAT 201' }));
    await answerArranged(user);
    await user.click(inSheet().getByRole('button', { name: 'Import 4 classes' }));
    expect(await screen.findByRole('dialog', { name: 'Schedule imported' })).toBeTruthy();
    expect(w.importRows).toHaveBeenCalledTimes(1);
    expect(w.importRows.mock.calls[0]![0].map((r: ChImportRow) => r.code)).toEqual(['PHIL 150', 'GEOG 110', 'MATH 232', 'ART 101']);
    await waitFor(() => expect(w.sync).toHaveBeenCalledTimes(4));
    // The current importer's start: the Monday after today (Wednesday the 14th), so a schedule read mid-term doesn't add meetings already held.
    for (const call of w.sync.mock.calls) expect(call[1]).toEqual({ semesterStartDate: '2026-10-19' });
    expect(w.sync.mock.calls.map((c) => c[0].code).sort()).toEqual(['ART 101', 'GEOG 110', 'MATH 232', 'PHIL 150']);
    expect(inSheet().getByText('4 classes imported')).toBeTruthy();
    // PHIL 150 has no days: it is saved, and the result says it isn't on the calendar and why, rather than "they're on your calendar".
    expect(inSheet().getByText("3 of 4 are on your calendar and repeat weekly until Dec 15. Not on your calendar: PHIL 150 (no meeting days). Open the class to add what’s missing.")).toBeTruthy();
    expect([...importSheet().querySelectorAll('.ch-cl-ok__chips > *')].map((s) => s.textContent)).toEqual(['PHIL 150', 'GEOG 110', 'MATH 232', 'ART 101']);
    // Only the class that isn't on the calendar is a button: it opens that class's form.
    expect([...importSheet().querySelectorAll('.ch-cl-ok__chips > button')].map((b) => b.getAttribute('aria-label'))).toEqual(['Open PHIL 150 to add what’s missing']);
    await expectCode('CH-12109', /3 overlaps with the team this week\.GEOG 110 meets over Practice; GEOG 110 meets over Practice/);
    expect(hapticSpy).toHaveBeenCalledWith('success');
    await user.click(inSheet().getByRole('button', { name: 'View classes' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(names()).toHaveLength(9);
    // The sheet opens at the beginning next time.
    await openImport(user);
    expect(inSheet().getByRole('radio', { name: 'Screenshot or file' })).toBeTruthy();
  });

  it('CH-12004 an import that does not save says so, keeps the review, and Retry imports it', async () => {
    const user = userEvent.setup();
    const base = fakeWrites();
    const importRows = failing({ success: false, error: 'new row violates row-level security policy' }, (rows: ChImportRow[]) => base.importRows(rows));
    const w = show(PREVIEW_CLASSES, { importRows });
    await openImport(user);
    await pasteAndRead(user);
    await reviewArrived();
    await answerArranged(user);
    await user.click(inSheet().getByRole('button', { name: 'Import 4 classes' }));
    await expectCode('CH-12004', /Couldn’t import your schedule.*Nothing was saved\. Try again\./);
    expect(hapticSpy).toHaveBeenCalledWith('error');
    expect(screen.getByRole('dialog', { name: 'Review your schedule' })).toBeTruthy();
    expect(names()).toHaveLength(5);
    expect(w.sync).not.toHaveBeenCalled();
    await user.click(within(code('CH-12004') as HTMLElement).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('dialog', { name: 'Schedule imported' })).toBeTruthy();
    expect(importRows).toHaveBeenCalledTimes(2);
  });

  it('CH-12307 a schedule that is already all there imports nothing, syncs nothing, and says why', async () => {
    const user = userEvent.setup();
    const w = show(PREVIEW_CLASSES, { importRows: vi.fn(async () => ({ success: true as const, data: { rows: [], skipped: ['STAT 201 - Probability and Statistics'] } })) });
    await openImport(user);
    await pasteAndRead(user);
    await reviewArrived();
    await answerArranged(user);
    await user.click(inSheet().getByRole('button', { name: 'Import 4 classes' }));
    expect(await screen.findByRole('dialog', { name: 'Nothing new to import' })).toBeTruthy();
    await expectCode('CH-12307', /Already on your schedule.*That class is already on your schedule, so nothing was imported\. Remove the existing entry first to import again\./);
    expect(w.sync).not.toHaveBeenCalled();
    expect(names()).toHaveLength(5);
    // The import itself succeeded once; a sync of nothing doesn't succeed a second time.
    expect(hapticSpy.mock.calls.filter(([feel]) => feel === 'success')).toHaveLength(1);
  });

  it('120902 the import result counts what was saved and says how many were already on the schedule and skipped, and what reached the calendar', async () => {
    const user = userEvent.setup();
    const importRows = vi.fn(async (rows: ChImportRow[]) => ({
      success: true as const,
      data: { rows: rows.filter((r) => r.days.length).slice(0, 3).map((r, i) => rowFor(`i${i}`, { ...r, semester: r.semester || 'Fall 2026' })), skipped: ['STAT 201 - Probability and Statistics', 'ART 101 - Drawing'] },
    }));
    show(PREVIEW_CLASSES, { importRows });
    await openImport(user);
    await pasteAndRead(user);
    await reviewArrived();
    await answerArranged(user);
    await user.click(inSheet().getByRole('button', { name: 'Import 4 classes' }));
    expect(await screen.findByRole('dialog', { name: 'Schedule imported' })).toBeTruthy();
    expect(inSheet().getByText('3 classes imported')).toBeTruthy();
    // The classes that reached the calendar, then the count of the ones the schedule already had.
    expect(await inSheet().findByText(/They’re on your calendar and repeat weekly until Dec 15\. 2 already on your schedule and skipped\./)).toBeTruthy();
  });

  it('CH-12307 an import retried after its answer was lost shows and syncs the classes the first attempt saved; a class the page already had stays skipped', async () => {
    const user = userEvent.setup();
    const geog = { code: 'GEOG 110', name: 'Global Environmental Change', instructor: '', days: ['M', 'W'], start: '15:30', end: '16:45', building: 'Carroll Hall', room: '111', credits: 3, semester: 'Fall 2026', notes: '' } as unknown as ChClassInput;
    const lost = rowFor('lost-1', geog);
    const had = PREVIEW_CLASSES.classes.list[0]!;
    const importRows = vi.fn(async () => ({
      success: true as const,
      data: { rows: [], skipped: [lost.class_name, classNameOf(had.code, had.name)], known: [lost, rowFor(had.id, { ...geog, code: had.code, name: had.name } as ChClassInput)] },
    }));
    const w = show(PREVIEW_CLASSES, { importRows });
    await openImport(user);
    await pasteAndRead(user);
    await reviewArrived();
    await answerArranged(user);
    await user.click(inSheet().getByRole('button', { name: 'Import 4 classes' }));
    await waitFor(() => expect(names()).toContain('Global Environmental Change'));
    await waitFor(() => expect(w.sync).toHaveBeenCalledTimes(1));
    expect((w.sync.mock.calls[0] as unknown as [{ id: string }])[0].id).toBe('lost-1');
    expect(names().filter((n) => n === had.name)).toHaveLength(1);
  });

  it('CH-12002 an import whose calendar sync partly fails keeps every class, names the one that did not sync, and Retry syncs again', async () => {
    const user = userEvent.setup();
    let broken = true;
    const sync = vi.fn(async (c: { code: string }) => (broken && c.code === 'MATH 232' ? { success: false, error: 'Could not determine semester dates' } : { success: true }));
    show(PREVIEW_CLASSES, { sync });
    await openImport(user);
    await pasteAndRead(user);
    await reviewArrived();
    await user.click(inSheet().getByRole('button', { name: 'Remove STAT 201' }));
    await answerArranged(user);
    await user.click(inSheet().getByRole('button', { name: 'Import 4 classes' }));
    await expectCode('CH-12002', /1 of 4 classes are saved, but not on your calendar.*MATH 232: Could not determine semester dates\. Try again\./);
    expect(
      await inSheet().findByText("Some didn’t reach your calendar. Use Retry sync on the Classes page. Not on your calendar: PHIL 150 (no meeting days). Open the class to add what’s missing."),
    ).toBeTruthy();
    expect(document.querySelector('.ch-cl-sync.is-failed')!.textContent).toContain('1 class is not on your calendar');
    broken = false;
    await user.click(within(code('CH-12002') as HTMLElement).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(document.querySelector('.ch-cl-sync')).toBeNull());
    expect(
      await inSheet().findByText("3 of 4 are on your calendar and repeat weekly until Dec 15. Not on your calendar: PHIL 150 (no meeting days). Open the class to add what’s missing."),
    ).toBeTruthy();
  });

  it('CH-12111 CH-12112 a file is refused before anything is sent: too large, or a kind the reader cannot take', async () => {
    const user = userEvent.setup();
    const w = show();
    await openImport(user);
    chooseFile('big.pdf', 'application/pdf', 13 * 1024 * 1024);
    await expectCode('CH-12111', /That file is too large.*Use a file under 12 MB\. A screenshot of the schedule page is usually under 2 MB\./);
    expect(code('CH-12111')!.getAttribute('role')).toBe('alert');
    expect(hapticSpy).toHaveBeenCalledWith('error');
    await user.click(inSheet().getByRole('button', { name: 'Choose another file' }));
    chooseFile('schedule.docx', 'application/msword');
    await expectCode('CH-12112', /We can’t read that file type.*Use a PNG, JPG or WebP screenshot, a PDF or a TXT file, or paste the text\./);
    expect(w.read).not.toHaveBeenCalled();
    await user.click(inSheet().getByRole('button', { name: 'Paste text instead' }));
    expect(inSheet().getByLabelText('Paste your schedule')).toBeTruthy();
  });

  it('CH-12113 CH-12114 what the reader answers picks the view: not a schedule, or no classes in it', async () => {
    const user = userEvent.setup();
    const read = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, kind: 'notSchedule', message: "This doesn't look like a class schedule (it reads as: receipt)." })
      .mockResolvedValueOnce({ ok: false, kind: 'none', message: "We read it but couldn't find course codes or times." });
    show(PREVIEW_CLASSES, { read });
    await openImport(user);
    chooseFile('receipt.png', 'image/png');
    await expectCode('CH-12113', /This doesn't look like a class schedule.*it reads as: receipt/);
    expect(read).toHaveBeenCalledWith({ kind: 'file', file: expect.objectContaining({ name: 'receipt.png' }) });
    await user.click(inSheet().getByRole('button', { name: 'Choose another file' }));
    chooseFile('blank.png', 'image/png');
    await expectCode('CH-12114', /No classes found.*We read it but couldn't find course codes or times\./);
    await user.click(inSheet().getByRole('button', { name: 'Paste text' }));
    expect(inSheet().getByLabelText('Paste your schedule')).toBeTruthy();
  });

  it('CH-12204 a reader that fails says so and offers the paste', async () => {
    const user = userEvent.setup();
    show(PREVIEW_CLASSES, { read: vi.fn().mockRejectedValue(new Error('boom')) });
    await openImport(user);
    chooseFile('schedule.png', 'image/png');
    await expectCode('CH-12204', /Reading the schedule didn’t finish.*Your schedule can still be added with Paste text\./);
    await user.click(inSheet().getByRole('button', { name: 'Paste text instead' }));
    expect(inSheet().getByLabelText('Paste your schedule')).toBeTruthy();
  });

  it('CH-12805 the drop zone is a real button that opens the file picker, and a dropped file is read', async () => {
    const user = userEvent.setup();
    const w = show();
    await openImport(user);
    const zone = inSheet().getByRole('button', { name: /Drop your schedule here/ });
    const open = vi.spyOn(fileInput(), 'click').mockImplementation(() => {});
    await user.click(zone);
    expect(open).toHaveBeenCalledTimes(1);
    const file = new File(['x'], 'week.png', { type: 'image/png' });
    fireEvent.dragOver(zone);
    expect(zone.className).toContain('is-over');
    fireEvent.drop(zone, { dataTransfer: { files: [file] } });
    await waitFor(() => expect(w.read).toHaveBeenCalledWith({ kind: 'file', file }));
    expect(await reviewArrived()).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// AI consent (App Store 5.1.2(i))
// ---------------------------------------------------------------------------

describe('Classes, AI consent', () => {
  /** The page inside the shell's consent gate, answering as told. */
  function showGated(answer: boolean, over: Partial<ChClassesWrites> = {}) {
    const writes = fakeWrites(over);
    const gate: CoachHelmConsentGate = { status: null, ensure: vi.fn(async () => answer), forget: vi.fn(), review: vi.fn(), withdraw: vi.fn(async () => true) };
    render(
      <LazyMotion features={domAnimation}>
        <ToastProvider>
          <CoachHelmConsentContext.Provider value={gate}>
            <div className="ch-root" data-ui="clubhouse">
              <ClassesView data={PREVIEW_CLASSES} writes={writes} />
            </div>
          </CoachHelmConsentContext.Provider>
        </ToastProvider>
      </LazyMotion>,
    );
    return { writes, gate };
  }

  it('CH-12205 a screenshot asks first: Not now reads nothing and says so; Try again asks again; text and PDF never ask', async () => {
    const user = userEvent.setup();
    const { writes, gate } = showGated(false);
    await openImport(user);
    chooseFile('week.png', 'image/png');
    await expectCode('CH-12205', /Not read.*CoachHelm needs your permission before it shares a file with Anthropic\./);
    expect(gate.ensure).toHaveBeenCalledTimes(1);
    expect(writes.read).not.toHaveBeenCalled();
    await user.click(inSheet().getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(gate.ensure).toHaveBeenCalledTimes(2));
    expect(writes.read).not.toHaveBeenCalled();
    await user.click(inSheet().getByRole('button', { name: 'Paste text instead' }));
    await pasteAndRead(user);
    await waitFor(() => expect(writes.read).toHaveBeenCalledTimes(1));
    expect(gate.ensure).toHaveBeenCalledTimes(2);
  });

  it('CH-12205 with a grant the screenshot is read; a server refusal forgets the grant so the next try asks', async () => {
    const user = userEvent.setup();
    const { writes, gate } = showGated(true, { read: vi.fn(async () => ({ ok: false as const, kind: 'consent' as const, message: 'Not read. CoachHelm needs your permission before it shares a file with Anthropic.' })) });
    await openImport(user);
    const file = chooseFile('week.png', 'image/png');
    await waitFor(() => expect(writes.read).toHaveBeenCalledWith({ kind: 'file', file }));
    await expectCode('CH-12205', /Not read/);
    expect(gate.forget).toHaveBeenCalledTimes(1);
  });
});

// ---------------------------------------------------------------------------
// Network and slow
// ---------------------------------------------------------------------------

describe('Classes, offline and slow', () => {
  let line: ReturnType<typeof vi.spyOn> | null = null;
  const goOffline = () => (line = vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false));
  afterEach(() => {
    line?.mockRestore();
    line = null;
    vi.useRealTimers();
  });

  it('CH-12002 a class saved just as the connection went is still marked as not on the calendar', async () => {
    const user = userEvent.setup();
    const base = fakeWrites();
    const w = show(PREVIEW_CLASSES, {
      save: vi.fn(async (...a: Parameters<ChClassesWrites['save']>) => {
        const r = await base.save(...a);
        // The class is stored; the network drops before the calendar is told.
        goOffline();
        return r;
      }),
    });
    await fillGeog(user);
    await submitForm(user);
    await expectCode('CH-1903', /GEOG 110 is saved, but not on your calendar: you’re offline/);
    await waitFor(() => expect(within(card(/^GEOG 110/)).getByText('Not on your calendar')).toBeTruthy());
    expect(w.sync).not.toHaveBeenCalled();
    expect(document.querySelector('.ch-cl-sync.is-failed')!.textContent).toContain('1 class is not on your calendar');
  });

  it('CH-12901 a screenshot needs a connection: offline it says so and Try again reads it once back; pasted text and a TXT file do not need one', async () => {
    const user = userEvent.setup();
    const w = show();
    await openImport(user);
    goOffline();
    const file = chooseFile('week.png', 'image/png');
    await expectCode('CH-12901', /You’re offline.*Reading a screenshot needs a connection\. Reconnect and try again, or paste the text, which works offline\./);
    expect(w.read).not.toHaveBeenCalled();
    line!.mockReturnValue(true);
    await user.click(inSheet().getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(w.read).toHaveBeenCalledWith({ kind: 'file', file }));
    await reviewArrived();
    await user.click(inSheet().getByRole('button', { name: 'Start over' }));
    await user.click(within(screen.getByRole('dialog', { name: 'Start over?' })).getByRole('button', { name: 'Start over' }));
    await screen.findByRole('dialog', { name: 'Import schedule' });
    line!.mockReturnValue(false);
    w.read.mockClear();
    chooseFile('week.txt', 'text/plain');
    await waitFor(() => expect(w.read).toHaveBeenCalledTimes(1));
    await reviewArrived();
    await user.click(inSheet().getByRole('button', { name: 'Start over' }));
    await user.click(within(screen.getByRole('dialog', { name: 'Start over?' })).getByRole('button', { name: 'Start over' }));
    await pasteAndRead(user);
    await waitFor(() => expect(w.read).toHaveBeenCalledTimes(2));
  });

  it('CH-12902 a read that is slow says so once; closing the sheet while it runs drops the answer, and the sheet opens at the beginning', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const answer = later<Awaited<ReturnType<ChClassesWrites['read']>>>();
    const w = show(PREVIEW_CLASSES, { read: vi.fn(() => answer.promise) });
    fireEvent.click(headerButton('Import schedule'));
    await screen.findByRole('dialog', { name: 'Import schedule' });
    fireEvent.click(inSheet().getByRole('radio', { name: 'Paste text' }));
    fireEvent.change(inSheet().getByLabelText('Paste your schedule'), { target: { value: PREVIEW_SCHEDULE_TEXT } });
    fireEvent.click(inSheet().getByRole('button', { name: 'Read schedule' }));
    await expectCode('CH-12402');
    expect(code('CH-12902')).toBeNull();
    await act(async () => void vi.advanceTimersByTime(CH_SLOW_SAVE_AFTER + 10));
    await expectCode('CH-12902', /This is taking longer than usual\. Keep this open\./);
    fireEvent.click(within(importSheet()).getByRole('button', { name: 'Close' }));
    // The pasted text goes with it, so it asks first (CH-8509).
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Discard your changes?' })).getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    // An answer that comes in after the sheet was closed is dropped: it draws nothing and buzzes nothing.
    hapticSpy.mockClear();
    await act(async () => answer.resolve({ ok: false, kind: 'fault', message: 'late' }));
    expect(hapticSpy).not.toHaveBeenCalledWith('error');
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(headerButton('Import schedule'));
    expect(await screen.findByRole('dialog', { name: 'Import schedule' })).toBeTruthy();
    expect(inSheet().getByRole('radio', { name: 'Screenshot or file' })).toBeTruthy();
    expect(w.read).toHaveBeenCalledTimes(1);
  });
});

// ---------------------------------------------------------------------------
// Review fixes
// ---------------------------------------------------------------------------

/** A class row for HIST 210 (Tuesday, no time) unless said otherwise. */
const rowIn = (n: number, over: Partial<ChClassInput> = {}): ChClassRow =>
  rowFor(`c0000000-0000-4000-8000-${String(n).padStart(12, '0')}`, {
    code: 'HIST 210',
    name: 'World History',
    instructor: '',
    days: ['T'],
    start: '',
    end: '',
    building: '',
    room: '',
    credits: 3,
    semester: 'Fall 2026',
    notes: '',
    ...over,
  });
/** The board's page with more classes among them. */
const pageWith = (...extra: ChClassRow[]): ChClassesPage => ({ ...PREVIEW_CLASSES, classes: { list: toChClasses([...PREVIEW_CLASS_ROWS, ...extra]), error: false } });

describe('Classes, calendar sync in the background', () => {
  it('121501 CH-12403 CH-12002 a saved class goes on the calendar in the background: the sheet is free meanwhile, and a class saved then is flagged with no toast, and Retry sync puts it there', async () => {
    const user = userEvent.setup();
    const held = later<{ success: boolean }>();
    const w = show(PREVIEW_CLASSES, { sync: vi.fn((c: ChClass) => (c.code === 'GEOG 110' ? held.promise : Promise.resolve({ success: true }))) });
    await fillGeog(user);
    await submitForm(user);
    expect(await screen.findByText('Class added')).toBeTruthy();
    await expectCode('CH-12403', /Adding to your calendar…/);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    // Add class again while the first is still going on the calendar: it works, and Cancel closes it.
    await user.click(headerButton('Add class'));
    await screen.findByRole('dialog', { name: 'Add a class' });
    expect((within(sheet()).getByRole('button', { name: 'Add class' }) as HTMLButtonElement).disabled).toBe(false);
    await user.click(within(sheet()).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await user.click(headerButton('Add class'));
    await screen.findByRole('dialog', { name: 'Add a class' });
    setField('Course code', 'MATH 232');
    setField('Course name', 'Linear Algebra');
    await submitForm(user);
    await waitFor(() => expect(w.save).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    // Another sync was running, so MATH 232 was not sent to the calendar: flagged, and no error toast (the flag and the header's Retry sync are the way back).
    await waitFor(() => expect(within(card(/^MATH 232/)).getByText('Not on your calendar')).toBeTruthy());
    expect(code('CH-12002')).toBeNull();
    expect(w.sync).toHaveBeenCalledTimes(1);
    await act(async () => held.resolve({ success: true }));
    await waitFor(() => expect(document.querySelector('.ch-cl-sync.is-failed')).not.toBeNull());
    await user.click(within(document.querySelector('.ch-cl-sync.is-failed') as HTMLElement).getByRole('button', { name: 'Retry sync' }));
    await waitFor(() => expect(w.sync.mock.calls.map((c) => c[0].code)).toContain('MATH 232'));
    await waitFor(() => expect(document.querySelector('.ch-cl-sync')).toBeNull());
  });

  it('CH-12403 an import goes on the calendar in the background: the result shows at once, and a second import can be sent while the calendar is still being told', async () => {
    const user = userEvent.setup();
    const held = later<{ success: boolean }>();
    show(PREVIEW_CLASSES, { sync: vi.fn(() => held.promise), read: vi.fn(async () => ({ ok: true as const, rows: PREVIEW_PARSED.slice(0, 4).map(toImportRow), warnings: [] })) });
    await openImport(user);
    await pasteAndRead(user);
    await reviewArrived();
    await answerArranged(user);
    await user.click(inSheet().getByRole('button', { name: 'Import 4 classes' }));
    expect(await screen.findByRole('dialog', { name: 'Schedule imported' })).toBeTruthy();
    expect(inSheet().getByText('Adding them to your calendar…')).toBeTruthy();
    await user.click(inSheet().getByRole('button', { name: 'View classes' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await openImport(user);
    await pasteAndRead(user);
    await reviewArrived();
    await answerArranged(user);
    // Every row is on the schedule by now, so the key counts none.
    expect((inSheet().getByRole('button', { name: 'Import' }) as HTMLButtonElement).disabled).toBe(false);
    await act(async () => held.resolve({ success: true }));
  });

  it('CH-12002 an import goes on the calendar in ONE call when the writes offer it, each class from its own start, and a class the call could not put there is flagged', async () => {
    const user = userEvent.setup();
    const syncMany = vi.fn(async (items: Array<{ c: ChClass }>) => items.map(({ c }) => (c.code === 'MATH 232' ? { success: false, error: 'Could not determine semester dates' } : { success: true })));
    const w = show(PREVIEW_CLASSES, { syncMany, read: vi.fn(async () => ({ ok: true as const, rows: PREVIEW_PARSED.slice(0, 4).map(toImportRow), warnings: [] })) });
    await openImport(user);
    await pasteAndRead(user);
    await reviewArrived();
    await answerArranged(user);
    await user.click(inSheet().getByRole('button', { name: 'Import 4 classes' }));
    await expectCode('CH-12002');
    expect(syncMany).toHaveBeenCalledTimes(1);
    expect(syncMany.mock.calls[0]![0].map((x: { c: ChClass }) => x.c.code)).toEqual(['PHIL 150', 'GEOG 110', 'MATH 232', 'ART 101']);
    for (const item of syncMany.mock.calls[0]![0] as Array<{ opts?: { semesterStartDate?: string } }>) expect(item.opts).toEqual({ semesterStartDate: '2026-10-19' });
    expect(w.sync).not.toHaveBeenCalled();
    expect(document.querySelector('.ch-cl-sync.is-failed')).not.toBeNull();
  });

  it('CH-12002 an import puts each class on the calendar from its own start: next Monday inside this term, the whole term for next term’s class; a Retry starts each where it did', async () => {
    const user = userEvent.setup();
    let broken = true;
    const sync = vi.fn(async () => (broken ? { success: false, error: 'Could not determine semester dates' } : { success: true }));
    const read = vi.fn(async () => ({ ok: true as const, rows: [toImportRow(PREVIEW_PARSED[0]!), { ...toImportRow(PREVIEW_PARSED[1]!), semester: 'Spring 2027' }], warnings: [] }));
    const w = show(PREVIEW_CLASSES, { sync, read });
    await openImport(user);
    await pasteAndRead(user);
    await reviewArrived();
    await answerArranged(user);
    await user.click(inSheet().getByRole('button', { name: 'Import 2 classes' }));
    await expectCode('CH-12002');
    const starts = () => Object.fromEntries(w.sync.mock.calls.map((c) => [c[0].code, c[1]]));
    expect(starts()).toEqual({ 'GEOG 110': { semesterStartDate: '2026-10-19' }, 'MATH 232': undefined });
    broken = false;
    w.sync.mockClear();
    await user.click(within(document.querySelector('.ch-cl-sync.is-failed') as HTMLElement).getByRole('button', { name: 'Retry sync' }));
    await waitFor(() => expect(w.sync).toHaveBeenCalledTimes(2));
    expect(starts()).toEqual({ 'GEOG 110': { semesterStartDate: '2026-10-19' }, 'MATH 232': undefined });
    // Each class repeats until the end of its own term, not one date for both.
    expect(await inSheet().findByText("They’re on your calendar and repeat weekly until the end of their terms, Dec 15 and May 15.")).toBeTruthy();
  });

  const OWN_TERM = [{ label: 'Fall 2026', start: '2026-08-17', end: '2026-12-04', timeZone: null }];
  it('classes-02 the form names the last day the calendar uses, the team’s own', async () => {
    const user = userEvent.setup();
    show({ ...PREVIEW_CLASSES, teamTerms: OWN_TERM });
    await user.click(headerButton('Add class'));
    await screen.findByRole('dialog', { name: 'Add a class' });
    expect(screen.getByText('Repeats weekly until Dec 4, the end of the term.')).toBeTruthy();
  });

  it('classes-02 the import names the last day the calendar uses, the team’s own', async () => {
    const user = userEvent.setup();
    show({ ...PREVIEW_CLASSES, teamTerms: OWN_TERM });
    await openImport(user);
    await pasteAndRead(user);
    await reviewArrived();
    await answerArranged(user);
    await user.click(inSheet().getByRole('button', { name: 'Import 4 classes' }));
    expect(await inSheet().findByText(/repeat weekly until Dec 4\./)).toBeTruthy();
  });

  it('classes-01 a class added in the last weeks of a term defaults to the coming one', async () => {
    const user = userEvent.setup();
    show({ ...PREVIEW_CLASSES, todayIso: '2026-12-08', term: termOn('2026-12-08')!, week: { dates: weekDates('2026-12-08'), events: [], error: false } });
    await user.click(headerButton('Add class'));
    await screen.findByRole('dialog', { name: 'Add a class' });
    expect(field('Term').value).toBe('Spring 2027');
  });

  it('CH-12002 a schedule read in early summer for the fall goes on the calendar for the whole fall, never from a summer start', async () => {
    const user = userEvent.setup();
    const w = show({ todayIso: '2026-07-08', term: termOn('2026-07-08')!, classes: { list: [], error: false }, week: { dates: weekDates('2026-07-08'), events: [], error: false } });
    await user.click(screen.getByRole('button', { name: 'Import schedule' }));
    await screen.findByRole('dialog', { name: 'Import schedule' });
    await pasteAndRead(user);
    await reviewArrived();
    await answerArranged(user);
    await user.click(inSheet().getByRole('button', { name: 'Import 5 classes' }));
    await waitFor(() => expect(w.sync).toHaveBeenCalledTimes(5));
    for (const call of w.sync.mock.calls) expect(call[1]).toBeUndefined();
    expect(await inSheet().findByText(/^4 of 5 are on your calendar and repeat weekly until Dec 15\./)).toBeTruthy();
  });

  it('a class saved is synced from its whole term, so a re-sync never removes the meetings already held; the header’s Retry does the same', async () => {
    const user = userEvent.setup();
    const sync = vi.fn().mockResolvedValueOnce({ success: false, error: 'Could not determine semester dates' }).mockResolvedValue({ success: true });
    const w = show(PREVIEW_CLASSES, { sync });
    await fillGeog(user);
    await submitForm(user);
    await expectCode('CH-12002');
    await user.click(within(document.querySelector('.ch-cl-sync.is-failed') as HTMLElement).getByRole('button', { name: 'Retry sync' }));
    await waitFor(() => expect(w.sync).toHaveBeenCalledTimes(2));
    for (const call of w.sync.mock.calls) expect(call[1]).toBeUndefined();
  });
});

describe('Classes, a change once the term has begun (CAL-C77)', () => {
  const editFirst = async (user: ReturnType<typeof userEvent.setup>, code: string) => {
    await user.click(card(new RegExp(`^${code}`)));
    await user.click(await screen.findByRole('button', { name: 'Edit class' }));
    await screen.findByRole('dialog', { name: 'Edit class' });
  };
  const ask = () => within(sheet()).queryByRole('group', { name: 'Change the calendar' });
  // October 14, 2026: Fall 2026 is under way.
  it('a new time asks where it starts, and from today leaves the meetings already held alone', async () => {
    const user = userEvent.setup();
    const w = show(PREVIEW_CLASSES);
    await editFirst(user, 'STAT 201');
    expect(ask()).toBeNull();
    setField('Ends', '10:20');
    expect((within(ask()!).getByRole('radio', { name: /^From today/ }) as HTMLInputElement).checked).toBe(true);
    await submitForm(user);
    await waitFor(() => expect(w.sync).toHaveBeenCalledTimes(1));
    expect(w.sync.mock.calls[0]![1]).toEqual({ keepBefore: PREVIEW_CLASSES.todayIso });
  });

  it('Whole term changes every meeting', async () => {
    const user = userEvent.setup();
    const w = show(PREVIEW_CLASSES);
    await editFirst(user, 'STAT 201');
    setField('Ends', '10:20');
    await user.click(within(ask()!).getByRole('radio', { name: /^Whole term/ }));
    await submitForm(user);
    await waitFor(() => expect(w.sync).toHaveBeenCalledTimes(1));
    expect(w.sync.mock.calls[0]![1]).toBeUndefined();
  });

  it('a new room asks nothing and leaves the meetings already held alone', async () => {
    const user = userEvent.setup();
    const w = show(PREVIEW_CLASSES);
    await editFirst(user, 'STAT 201');
    setField('Room', '9');
    expect(ask()).toBeNull();
    await submitForm(user);
    await waitFor(() => expect(w.sync).toHaveBeenCalledTimes(1));
    expect(w.sync.mock.calls[0]![1]).toEqual({ keepBefore: PREVIEW_CLASSES.todayIso });
  });

  it('a class that never reached the calendar goes on for its whole term when it is edited', async () => {
    const user = userEvent.setup();
    const stat = PREVIEW_CLASSES.classes.list.find((c) => c.code === 'STAT 201')!;
    const w = show({ ...PREVIEW_CLASSES, offCalendar: [stat.id] });
    await editFirst(user, 'STAT 201');
    setField('Ends', '10:20');
    expect(ask()).toBeNull();
    await submitForm(user);
    await waitFor(() => expect(w.sync).toHaveBeenCalledTimes(1));
    expect(w.sync.mock.calls[0]![1]).toBeUndefined();
  });
});

describe('Classes, review fixes on screen', () => {

  it('CH-12004 CH-12109 the import result says which classes are not on the calendar and why, and counts only the ones that are', async () => {
    const user = userEvent.setup();
    const hist = toImportRow({ ...PREVIEW_PARSED[0]!, id: 'p9', course_code: 'HIST 210', course_name: 'World History', days: ['T'], start_time: '', end_time: '' });
    const w = show(PREVIEW_CLASSES, { read: vi.fn(async () => ({ ok: true as const, rows: [toImportRow(PREVIEW_PARSED[0]!), hist, toImportRow(PREVIEW_PARSED[3]!)], warnings: [] })) });
    await openImport(user);
    await pasteAndRead(user);
    await reviewArrived();
    await answerArranged(user);
    await user.click(inSheet().getByRole('button', { name: 'Import 3 classes' }));
    expect(
      await inSheet().findByText(
        "1 of 3 is on your calendar and repeats weekly until Dec 15. Not on your calendar: HIST 210 (no time set) and PHIL 150 (no meeting days). Open the class to add what’s missing.",
      ),
    ).toBeTruthy();
    expect(w.sync).toHaveBeenCalledTimes(3);
  });

  it('CH-12109 an import of classes that are all off the calendar does not say they are on it', async () => {
    const user = userEvent.setup();
    show(PREVIEW_CLASSES, { read: vi.fn(async () => ({ ok: true as const, rows: [toImportRow(PREVIEW_PARSED[3]!)], warnings: [] })) });
    await openImport(user);
    await pasteAndRead(user);
    await reviewArrived();
    await answerArranged(user);
    await user.click(inSheet().getByRole('button', { name: 'Import 1 class' }));
    const result = await inSheet().findByText(/^Not on your calendar: PHIL 150 \(no meeting days\)\./);
    expect(result.textContent).not.toMatch(/on your calendar and repeat/);
    // Its chip opens the class's form, in place of the result (one dialog at a time).
    await user.click(inSheet().getByRole('button', { name: 'Open PHIL 150 to add what’s missing' }));
    expect(await screen.findByRole('dialog', { name: 'Edit class' })).toBeTruthy();
    expect(field('Course code').value).toBe('PHIL 150');
    expect(screen.queryByRole('dialog', { name: 'Schedule imported' })).toBeNull();
  });

  it('CH-12109 the import result counts overlaps with this week’s practice only for classes in this term', async () => {
    const user = userEvent.setup();
    // GEOG 110 meets Monday and Wednesday at 3:30 PM, over practice; in Spring 2027 it meets no practice this week.
    show(PREVIEW_CLASSES, { read: vi.fn(async () => ({ ok: true as const, rows: [{ ...toImportRow(PREVIEW_PARSED[0]!), semester: 'Spring 2027' }], warnings: [] })) });
    await openImport(user);
    await pasteAndRead(user);
    await reviewArrived();
    await answerArranged(user);
    await user.click(inSheet().getByRole('button', { name: 'Import 1 class' }));
    expect(await inSheet().findByText('1 class imported')).toBeTruthy();
    expect(code('CH-12109')).toBeNull();
  });

  it('CH-12107 CH-12108 the form’s overlap checks count only classes in the term it is set to', async () => {
    const user = userEvent.setup();
    // A class in next term at the same days and times as the draft below.
    const w = show(pageWith(rowIn(96, { code: 'GEOG 110', name: 'Global Environmental Change', days: ['M', 'W'], start: '10:00', end: '11:00', semester: 'Spring 2027' })));
    await user.click(headerButton('Add class'));
    await screen.findByRole('dialog', { name: 'Add a class' });
    setField('Course code', 'X 1');
    setField('Course name', 'X');
    await user.click(day('Mon'));
    await user.click(day('Wed'));
    setField('Starts', '10:00');
    setField('Ends', '11:00');
    // In Fall 2026 it overlaps ECON 310 (10:10 to 11:25), and not next spring's GEOG 110 that meets at exactly this time.
    await expectCode('CH-12108', /ECON 310 on Mon, Wed/);
    expect(code('CH-12108')!.textContent).not.toMatch(/GEOG 110/);
    // Set to Spring 2027 it is GEOG 110's term: the exact match is refused, and this fall's ECON 310 no longer counts.
    fireEvent.change(field('Term'), { target: { value: 'Spring 2027' } });
    await waitFor(() => expect(code('CH-12108')).toBeNull());
    await submitForm(user);
    await expectCode('CH-12107', /GEOG 110 already meets at exactly this time/);
    expect(w.save).not.toHaveBeenCalled();
    // Back in Fall 2026 the same days and times are nobody's exact match, so it saves.
    fireEvent.change(field('Term'), { target: { value: 'Fall 2026' } });
    await waitFor(() => expect(code('CH-12107')).toBeNull());
    await submitForm(user);
    await waitFor(() => expect(w.save).toHaveBeenCalledTimes(1));
  });

  it('CH-12109 the form’s team overlap is this week’s, so a class set to another term meets none of it', async () => {
    const user = userEvent.setup();
    show();
    await user.click(headerButton('Add class'));
    await screen.findByRole('dialog', { name: 'Add a class' });
    await user.click(day('Mon'));
    setField('Starts', '15:30');
    setField('Ends', '16:45');
    await expectCode('CH-12109', /Overlaps the team.*Practice on Mon/);
    fireEvent.change(field('Term'), { target: { value: 'Spring 2027' } });
    await waitFor(() => expect(code('CH-12109')).toBeNull());
    fireEvent.change(field('Term'), { target: { value: 'Fall 2026' } });
    await expectCode('CH-12109', /Practice on Mon/);
  });

  it('CH-12001 a failed save and its Retry, and another tap on Add in the same sheet, carry one row id; the next sheet gets a new one', async () => {
    const user = userEvent.setup();
    const base = fakeWrites();
    const bad = { success: false, error: 'new row violates row-level security policy' };
    const save = vi
      .fn()
      .mockResolvedValueOnce(bad)
      .mockResolvedValueOnce(bad)
      .mockImplementation((i: ChClassInput, e: ChClass | null, id: string) => base.save(i, e, id));
    show(PREVIEW_CLASSES, { save });
    await fillGeog(user);
    await submitForm(user);
    await expectCode('CH-12001');
    // Tapped again in the same sheet: the row the first attempt may have stored is the one this reaches.
    await submitForm(user);
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
    await user.click(within(code('CH-12001') as HTMLElement).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(names()).toEqual(ORDER_WITH_GEOG));
    const ids = save.mock.calls.map((c) => c[2]);
    expect(ids[0]).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(new Set(ids).size).toBe(1);
    // A new sheet is a new class.
    await user.click(headerButton('Add class'));
    await screen.findByRole('dialog', { name: 'Add a class' });
    setField('Course code', 'MATH 232');
    setField('Course name', 'Linear Algebra');
    await submitForm(user);
    await waitFor(() => expect(save).toHaveBeenCalledTimes(4));
    expect(save.mock.calls[3]![2]).not.toBe(ids[0]);
  });

  it('CH-12401 the route’s loading skeleton is the player’s (a coach on Classes gets the frame’s not-rebuilt state instead)', () => {
    const shellRole = 'player' as const;
    render(
      <ClubhouseMarker role={shellRole}>
        <ClassesLoading />
      </ClubhouseMarker>,
    );
    expect(code('CH-12401')).not.toBeNull();
    expect(screen.queryByText('Loading classes…')).toBeNull();
  });
});

describe('Classes reader', () => {
  it('pasted text is read with the current parser: a portal table gives its classes, and text with no class in it says so', async () => {
    const r = await readScheduleLive({ kind: 'text', text: PREVIEW_SCHEDULE_TEXT });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.rows.map((x) => x.code)).toEqual(['STAT 201', 'ECON 310']);
    expect(r.rows[0]).toMatchObject({
      name: 'Probability and Statistics',
      instructor: 'Dr. L. Osei',
      days: ['T', 'Th'],
      start: '09:00',
      end: '10:15',
      building: 'Hanes Hall',
      room: '120',
      credits: 3,
    });
    expect(await readScheduleLive({ kind: 'text', text: 'hello there' })).toMatchObject({ ok: false, kind: 'none' });
  });

  it('a TXT file is read the same way; a file it cannot take is refused with the reason', async () => {
    const txt = new File([PREVIEW_SCHEDULE_TEXT], 'week.txt', { type: 'text/plain' });
    expect(await readScheduleLive({ kind: 'file', file: txt })).toMatchObject({ ok: true });
    const bad = new File(['x'], 'week.docx', { type: 'application/msword' });
    expect(await readScheduleLive({ kind: 'file', file: bad })).toMatchObject({ ok: false, kind: 'unsupported' });
    const big = new File(['x'], 'week.pdf', { type: 'application/pdf' });
    Object.defineProperty(big, 'size', { value: 13 * 1024 * 1024 });
    expect(await readScheduleLive({ kind: 'file', file: big })).toMatchObject({ ok: false, kind: 'tooLarge' });
  });

  it('a large photo is not refused for its size on disk: what is sent is measured, against what one request can carry (UP-1)', async () => {
    // jsdom has no image decoder, so each photo is sent as it is: the path a browser takes for a format it cannot open.
    actions.extract.mockReset();
    actions.extract.mockResolvedValue({ success: true, classes: [{ id: 'r1', course_code: 'STAT 201', course_name: 'Statistics', instructor: '', days: ['M'], start_time: '09:00', end_time: '09:50', location: '', building: '', room: '', credits: 3, semester: 'Fall 2026' }], warnings: [] });
    const photo = new File(['x'], 'IMG_2041.png', { type: 'image/png' });
    Object.defineProperty(photo, 'size', { value: 13 * 1024 * 1024 });
    expect(await readScheduleLive({ kind: 'file', file: photo })).toMatchObject({ ok: true });
    expect(actions.extract).toHaveBeenCalledTimes(1);
    // One that is still past the ceiling once it is ready to send is refused, and nothing is sent.
    actions.extract.mockClear();
    const huge = new File([new Uint8Array(12.5 * 1024 * 1024)], 'IMG_2042.png', { type: 'image/png' });
    expect(await readScheduleLive({ kind: 'file', file: huge })).toMatchObject({ ok: false, kind: 'tooLarge' });
    expect(actions.extract).not.toHaveBeenCalled();
    // 3.5 MB sent as it is is 4.7 MB of base64, past the ~4.5 MB a request body may be on Vercel: refused here, in words.
    const past = new File([new Uint8Array(3.5 * 1024 * 1024)], 'IMG_2043.png', { type: 'image/png' });
    expect(await readScheduleLive({ kind: 'file', file: past })).toEqual({ ok: false, kind: 'tooLarge', message: 'That image is too large to send. Use a PNG or JPG screenshot, or paste the text.' });
    expect(actions.extract).not.toHaveBeenCalled();
  });
});
