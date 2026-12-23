import { describe, expect, it } from 'vitest';
import { generateDemoTeam } from '../../../../src/lib/golf/demo/generate';
import { dayLabel, weekday } from '../../../../src/lib/golf/demo/calendar';
import {
  REVIEW_SEED,
  TIME_ZONE,
  VIRTUAL_ANCHOR,
  buildReviewPlan,
  formatPlan,
  generatePassword,
  ids,
  initialShiftDays,
  relabelDays,
  renameText,
  reviewAccounts,
  satisfiesPasswordRule,
  shiftInstant,
  shotGroups,
  transformValue,
  virtualTodayFor,
} from '../plan';
import { formatCredentials, parseCredentials } from '../credentials';
import { resolveTarget } from '../target';

const COACH_USER = '00000000-0000-4000-8000-000000000001';
const CHANNEL = '00000000-0000-4000-8000-000000000002';

function planFor(realToday: string, now = new Date(`${realToday}T23:00:00Z`)) {
  const shiftDays = initialShiftDays(realToday);
  const accounts = reviewAccounts();
  const userIdByStory = Object.fromEntries(accounts.filter((a) => a.story).map((a, i) => [a.story!, `00000000-0000-4000-8000-0000000001${String(i).padStart(2, '0')}`]));
  const dataset = generateDemoTeam({ teamId: ids.team, today: virtualTodayFor(realToday, shiftDays), timeZone: TIME_ZONE, coachUserId: COACH_USER, coachId: ids.coach, teamChannelId: CHANNEL, seed: REVIEW_SEED });
  return { plan: buildReviewPlan({ dataset, realToday, shiftDays, now, coachUserId: COACH_USER, teamChannelId: CHANNEL, userIdByStory, accounts }), accounts, shiftDays };
}

describe('password rule', () => {
  it('accepts only passwords with lower, upper, digit and symbol', () => {
    expect(satisfiesPasswordRule('Abcdefgh1!xy')).toBe(true);
    expect(satisfiesPasswordRule('abcdefgh1!xy')).toBe(false);
    expect(satisfiesPasswordRule('ABCDEFGH1!XY')).toBe(false);
    expect(satisfiesPasswordRule('Abcdefghij!x')).toBe(false);
    expect(satisfiesPasswordRule('Abcdefghij1x')).toBe(false);
    expect(satisfiesPasswordRule('Ab1!')).toBe(false);
  });

  it('generates passwords that always satisfy it and differ', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 500; i++) {
      const pw = generatePassword();
      expect(pw).toHaveLength(24);
      expect(satisfiesPasswordRule(pw)).toBe(true);
      seen.add(pw);
    }
    expect(seen.size).toBe(500);
  });

  it('keeps every class even when the random source always picks the first character', () => {
    const pw = generatePassword(12, () => 0);
    expect(satisfiesPasswordRule(pw)).toBe(true);
  });
});

describe('production refusal', () => {
  it('refuses the production project unless HELM_ALLOW_PRODUCTION=1', () => {
    expect(() => resolveTarget('https://qmnssrrolpinvwjjnufo.supabase.co', {})).toThrow(/refuses to run/);
    expect(() => resolveTarget('https://qmnssrrolpinvwjjnufo.supabase.co', { HELM_ALLOW_PRODUCTION: 'true' })).toThrow(/refuses to run/);
    expect(resolveTarget('https://qmnssrrolpinvwjjnufo.supabase.co', { HELM_ALLOW_PRODUCTION: '1' })).toBe('qmnssrrolpinvwjjnufo');
  });

  it('runs against staging and refuses a missing target', () => {
    expect(resolveTarget('https://ybmwektreyrwjscxlogv.supabase.co', {})).toBe('ybmwektreyrwjscxlogv');
    expect(() => resolveTarget(undefined, {})).toThrow(/not set/);
  });
});

describe('time shift', () => {
  it('moves by whole weeks so weekdays stay right', () => {
    for (const day of ['2026-12-16', '2026-12-19', '2027-01-04', '2027-05-30']) {
      const shift = initialShiftDays(day);
      expect(Math.abs(shift % 7)).toBe(0);
      const virtual = virtualTodayFor(day, shift);
      expect(weekday(virtual)).toBe(weekday(day));
      expect(Math.abs(Date.parse(virtual) - Date.parse(VIRTUAL_ANCHOR))).toBeLessThanOrEqual(3 * 86_400_000);
    }
  });

  it('keeps the wall-clock time across daylight saving', () => {
    // 08:00 in New York in March (EDT) is 08:00 in December (EST).
    const march = '2027-03-22T12:00:00.000Z';
    const moved = shiftInstant(march, -84);
    expect(moved).toBe('2026-12-28T13:00:00.000Z');
  });

  it('relabels day names for the shifted calendar', () => {
    expect(relabelDays('Lineup for Monday, Mar 29: five players.', -84, '2027-03-10')).toBe('Lineup for Monday, Jan 4: five players.');
    // The script finds a day by the shape dayLabel writes: change one without the other and the dates stop moving.
    expect(relabelDays(`Vans leave ${dayLabel('2027-03-29')} at 11:00.`, -84, '2027-03-10')).toBe(`Vans leave ${dayLabel('2027-01-04')} at 11:00.`);
    expect(relabelDays('No day here.', -84, '2027-03-10')).toBe('No day here.');
  });

  it('shifts dates and instants inside nested values and leaves times of day alone', () => {
    const v = transformValue({ d: '2027-03-29', at: '2027-03-29T12:00:00.000Z', t: '11:00', nested: [{ eventStart: '2027-03-29T12:00:00.000Z' }] }, -84, '2027-03-10') as Record<string, unknown>;
    expect(v.d).toBe('2027-01-04');
    expect(v.at).toBe('2027-01-04T13:00:00.000Z');
    expect(v.t).toBe('11:00');
    expect((v.nested as Array<Record<string, unknown>>)[0]!.eventStart).toBe('2027-01-04T13:00:00.000Z');
  });
});

describe('the plan', () => {
  const { plan, accounts } = planFor('2026-12-16');

  it('names nothing after the demo team, a season term or test data', () => {
    const text = JSON.stringify([plan.tables, plan.conversations]);
    expect(renameText('Demo University')).toBe('Review University');
    for (const word of [/Demo/, /Spring/, /Fall qualifier/, /lorem/i, /\bfoo\b/i, /\btest\b/i]) expect(text).not.toMatch(word);
    expect(plan.tables.golf_rounds.every((r) => r.is_test === false)).toBe(true);
  });

  it('puts rounds in the past and events ahead of today', () => {
    const today = plan.realToday;
    expect(plan.tables.golf_rounds.every((r) => String(r.round_date) < today)).toBe(true);
    const recent = plan.tables.golf_rounds.filter((r) => String(r.round_date) >= '2026-09-23');
    expect(recent.length).toBeGreaterThan(60);
    const upcoming = plan.tables.golf_events.filter((e) => String(e.start_time).slice(0, 10) > today && String(e.start_time).slice(0, 10) <= '2027-02-10');
    for (const kind of ['practice', 'qualifier', 'tournament', 'travel']) expect(upcoming.some((e) => e.event_type === kind)).toBe(true);
    expect(plan.tables.golf_travel_itineraries.some((t) => String(t.departure_date) > today)).toBe(true);
  });

  it('never dates a row in the future it was made', () => {
    const now = new Date('2026-12-16T23:00:00Z').toISOString();
    for (const rows of Object.values(plan.tables)) for (const r of rows) if (typeof r.created_at === 'string') expect(r.created_at <= now).toBe(true);
  });

  it('gives every player a login and the review addresses to the two review players', () => {
    expect(plan.tables.golf_players).toHaveLength(9);
    expect(plan.tables.golf_players.every((p) => typeof p.user_id === 'string')).toBe(true);
    const emails = plan.tables.golf_players.map((p) => p.email);
    expect(emails).toContain('appreview.player@golfhelmdemo.com');
    expect(emails).toContain('appreview.delete@golfhelmdemo.com');
    expect(accounts.filter((a) => a.handedToReview).map((a) => a.email).sort()).toEqual([
      'appreview.coach@golfhelmdemo.com',
      'appreview.delete@golfhelmdemo.com',
      'appreview.player@golfhelmdemo.com',
    ]);
  });

  it('adds a DM, a group thread, a channel conversation and an announcement to acknowledge', () => {
    expect(plan.conversations).toHaveLength(2);
    // The inbox reads a group from is_team_chat (the app sets it on every coach-made group): without it the group
    // was drawn as a one-to-one named for its first member.
    const [dm, group] = [plan.conversations.find((c) => c.title === null)!, plan.conversations.find((c) => c.title !== null)!];
    expect(dm.is_team_chat).toBe(false);
    expect(group).toMatchObject({ is_team_chat: true, is_team_channel: false });
    expect(String(group.title)).toMatch(/travel group$/);
    expect(plan.tables.golf_announcements).toHaveLength(2);
    expect(plan.tables.golf_announcements.filter((a) => a.requires_acknowledgement === true)).toHaveLength(1);
    const channel = plan.tables.golf_messages.filter((m) => m.conversation_id === CHANNEL);
    expect(new Set(channel.map((m) => m.sender_id)).size).toBeGreaterThan(3);
    expect(plan.tables.golf_tasks.length).toBeGreaterThanOrEqual(2);
  });

  it('is the same plan on a second run the same day', () => {
    const again = planFor('2026-12-16').plan;
    expect(JSON.stringify(again.tables.golf_rounds.map((r) => r.id))).toBe(JSON.stringify(plan.tables.golf_rounds.map((r) => r.id)));
  });

  it('a week later, under the recorded shift, keeps every round it wrote and adds the new ones', () => {
    const accounts2 = reviewAccounts();
    const shift = initialShiftDays('2026-12-16');
    const userIdByStory = Object.fromEntries(accounts2.filter((a) => a.story).map((a, i) => [a.story!, `00000000-0000-4000-8000-0000000001${String(i).padStart(2, '0')}`]));
    const dataset = generateDemoTeam({ teamId: ids.team, today: virtualTodayFor('2026-12-23', shift), timeZone: TIME_ZONE, coachUserId: COACH_USER, coachId: ids.coach, teamChannelId: CHANNEL, seed: REVIEW_SEED });
    const later = buildReviewPlan({ dataset, realToday: '2026-12-23', shiftDays: shift, now: new Date('2026-12-23T23:00:00Z'), coachUserId: COACH_USER, teamChannelId: CHANNEL, userIdByStory, accounts: accounts2 });
    const before = new Map(plan.tables.golf_rounds.map((r) => [String(r.id), r.round_date]));
    const after = new Map(later.tables.golf_rounds.map((r) => [String(r.id), r.round_date]));
    for (const [id, date] of before) expect(after.get(id)).toBe(date);
    expect(after.size).toBeGreaterThanOrEqual(before.size);
  });

  it('prints counts, accounts and the credentials path, and never a password', () => {
    const text = formatPlan(plan, accounts, { projectRef: 'ybmwektreyrwjscxlogv', credentialsPath: '/x/credentials-ybmwektreyrwjscxlogv.txt', shiftRecorded: false });
    expect(text).toContain('Review University Golf');
    expect(text).toContain('appreview.coach@golfhelmdemo.com');
    expect(text).toContain('| golf_rounds | ');
    expect(text).toContain('/x/credentials-ybmwektreyrwjscxlogv.txt');
    expect(text).not.toMatch(/password:/i);
  });

  it('groups shots by hole in order', () => {
    const g = shotGroups([{ hole_number: 2, shot_number: 2 }, { hole_number: 1, shot_number: 1 }, { hole_number: 2, shot_number: 1 }]);
    expect(g.map((x) => x.hole_number)).toEqual([1, 2]);
    expect(g[1]!.shots.map((s) => s.shot_number)).toEqual([1, 2]);
  });
});

describe('credentials file', () => {
  it('round-trips the three review logins and leaves roster logins out', () => {
    const accounts = reviewAccounts();
    const passwords = new Map(accounts.map((a) => [a.email, generatePassword()]));
    const text = formatCredentials({ projectRef: 'ref', teamName: 'Review University Golf', writtenAt: '2026-12-16T00:00:00Z', accounts, passwords });
    const parsed = parseCredentials(text);
    expect(parsed.size).toBe(3);
    for (const a of accounts.filter((x) => x.handedToReview)) expect(parsed.get(a.email)).toBe(passwords.get(a.email));
    for (const a of accounts.filter((x) => !x.handedToReview)) expect(text).not.toContain(a.email);
  });
});
