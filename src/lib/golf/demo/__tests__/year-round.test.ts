import { createHash } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { DEMO_TEAM_ID } from '@/lib/demo/config';
import { addDays, daysBetween } from '../calendar';
import { checkDemoCoverage, formatCoverage } from '../coverage';
import { generateDemoTeam, rowKey, type DemoDataset, type DemoTable } from '../generate';

/**
 * The demo link is sent on any day of the year, winter and summer breaks
 * included, so the team has to look alive on every one of them.
 */
const DAYS = ['2026-10-15', '2026-12-22', '2026-12-26', '2027-01-05', '2027-03-17', '2027-05-20', '2027-07-04', '2027-08-05'];
/** A later day with the same lookback window as 22 Dec. */
const LATER = '2026-12-29';

const data = new Map<string, DemoDataset>();
beforeAll(() => {
  for (const today of [...DAYS, LATER]) {
    data.set(
      today,
      generateDemoTeam({
        teamId: DEMO_TEAM_ID,
        today,
        timeZone: 'America/New_York',
        coachUserId: '00000000-0000-4000-8000-0000000000c1',
        coachId: '00000000-0000-4000-8000-0000000000c3',
        teamChannelId: '00000000-0000-4000-8000-0000000000c2',
      }),
    );
  }
}, 60_000);

const day = (v: unknown) => String(v).slice(0, 10);
const hash = (x: unknown) => createHash('sha256').update(JSON.stringify(x)).digest('hex');

it('has the first practice back drafted during the winter break', () => {
  for (const today of ['2026-12-22', '2026-12-26', '2027-01-05']) {
    expect(data.get(today)!.tables.golf_practice_plans.filter((p) => p.status === 'draft').length, today).toBeGreaterThanOrEqual(1);
  }
});

describe.each(DAYS)('the demo team on %s', (today) => {
  it('passes the coverage check', () => {
    const report = checkDemoCoverage({ today, tables: data.get(today)!.tables });
    expect(report.ok, formatCoverage(report)).toBe(true);
  });

  it('has a recent round for every player who can play', () => {
    for (const p of data.get(today)!.players.filter((x) => x.key !== 'injured')) {
      expect(p.last, p.key).not.toBeNull();
      expect(daysBetween(p.last!, today), p.key).toBeLessThanOrEqual(21);
    }
  });

  it('has practice plans to look at, and none written in the future', () => {
    const t = data.get(today)!.tables;
    const eventDay = new Map(t.golf_events.map((e) => [e.id, day(e.start_time)]));
    const past = t.golf_practice_plans.filter((p) => p.status === 'published' && eventDay.get(p.event_id)! < today);
    expect(past.length).toBeGreaterThanOrEqual(8);
    expect(t.golf_practice_plans.filter((p) => day(p.created_at) > today)).toEqual([]);
  });

  it('has something coming up, nothing overdue and a recent message', () => {
    const t = data.get(today)!.tables;
    const starts = t.golf_events.map((e) => day(e.start_time));
    const within = (n: number) => starts.filter((s) => s >= today && s <= addDays(today, n)).length;
    expect(within(7)).toBeGreaterThanOrEqual(1);
    expect(within(14)).toBeGreaterThanOrEqual(2);
    expect(t.golf_tasks.filter((x) => x.status !== 'completed' && String(x.due_date) < today)).toEqual([]);
    const lastMessage = t.golf_messages.map((m) => day(m.created_at)).sort().at(-1);
    expect(lastMessage).toBeDefined();
    expect(daysBetween(lastMessage!, today)).toBeLessThanOrEqual(14);
  });
});

describe('the winter break', () => {
  it('requires nothing: no practice on the calendar and no attendance to answer', () => {
    const t = data.get('2026-12-22')!.tables;
    const inBreak = t.golf_events.filter((e) => day(e.start_time) > '2026-11-20' && day(e.start_time) <= '2027-01-11');
    expect(inBreak.map((e) => e.title)).toContain('Players report back');
    expect(inBreak.filter((e) => e.event_type === 'practice' || e.requires_rsvp === true)).toEqual([]);
    const ids = new Set(inBreak.map((e) => e.id));
    expect(t.golf_event_attendance.filter((a) => ids.has(a.event_id))).toEqual([]);
  });

  it('logs rounds on players\' own courses, never on a holiday', () => {
    const rounds = data.get('2027-01-05')!.tables.golf_rounds.filter((r) => String(r.round_date) > '2026-11-20');
    expect(rounds.length).toBeGreaterThan(40);
    expect(rounds.filter((r) => r.round_type !== 'practice')).toEqual([]);
    expect(rounds.filter((r) => ['11-26', '12-24', '12-25', '12-31', '01-01'].includes(String(r.round_date).slice(5)))).toEqual([]);
    expect(new Set(rounds.map((r) => r.course_name)).size).toBeGreaterThan(2);
  });

  it('leaves a past day as it was when generated a week later', () => {
    const before = data.get('2026-12-22')!.tables;
    const after = data.get(LATER)!.tables;
    const same = (table: DemoTable, keep: (r: Record<string, unknown>) => boolean) => {
      const next = new Map(after[table].map((r) => [rowKey(table, r), hash(r)]));
      const rows = before[table].filter(keep);
      expect(rows.length, table).toBeGreaterThan(0);
      expect(rows.filter((r) => next.get(rowKey(table, r)) !== hash(r)).map((r) => rowKey(table, r)), table).toEqual([]);
    };
    same('golf_rounds', () => true);
    same('golf_holes', () => true);
    same('golf_shots', () => true);
    same('golf_messages', () => true);
    same('golf_announcements', () => true);
    same('golf_events', (e) => day(e.start_time) >= '2026-11-21' && day(e.start_time) < '2026-12-22');
  });
});
