import { describe, expect, it } from 'vitest';
import { aliasId, aliasText, golfOldAddress, golfRedirectRole, isGolfOldAddress } from '@/lib/golf/old-addresses';

const PID = '0b6c1d2e-3f40-4a51-8b62-7c83d94e0f15';
const go = (path: string, role: 'coach' | 'player', query = '') => golfOldAddress(`/golf/dashboard/${path}`, new URLSearchParams(query), role);

describe('golfOldAddress, a player (PMAC-11)', () => {
  it('sends a player off the coach-only pages before they render', () => {
    expect(go('whats-new', 'player')).toBe('/golf/dashboard');
    expect(go('live/', 'player')).toBe('/golf/dashboard');
    expect(go('recruiting', 'player')).toBe('/golf/dashboard');
    expect(go('team', 'player')).toBe('/golf/dashboard/settings?section=golf');
    expect(go('coachhelm/chat', 'player')).toBe('/golf/dashboard/coachhelm');
    expect(go('qualifiers/new', 'player')).toBe('/golf/dashboard/qualifiers');
    for (const p of ['history', 'new', 'compare', 'links']) expect(go(`tournaments/${p}`, 'player'), p).toBe('/golf/dashboard/tournaments');
  });

  it("sends a player from Practice's coach pages to their own Practice, and from the builder to the plan", () => {
    for (const p of ['drills', 'drills/abc', 'groups', 'templates', 'format', 'print/abc']) {
      expect(go(`practice/${p}`, 'player')).toBe('/golf/dashboard/practice');
    }
    expect(go('practice/plan/p1/edit', 'player')).toBe('/golf/dashboard/practice/plan/p1');
  });

  it('leaves every page that is theirs alone', () => {
    for (const p of ['practice', 'practice/plan/p1', 'coachhelm', 'live-feed', 'whats-new-x', 'rounds/new', 'rounds/recover', 'classes', 'roster', 'practice/drills/a/b', `tournaments/${PID}`, `qualifiers/${PID}`]) {
      expect(go(p, 'player'), p).toBeNull();
    }
    expect(golfOldAddress('/golf/dashboard', new URLSearchParams(), 'player')).toBeNull();
  });
});

describe('golfOldAddress, a coach (ALL-C34)', () => {
  it('sends each old address to its final page in one step', () => {
    expect(go('team', 'coach')).toBe('/golf/dashboard/settings?section=team');
    expect(go(`roster/${PID}`, 'coach')).toBe(`/golf/dashboard/stats?player=${PID}`);
    expect(go(`coachhelm/qualifying/${PID}`, 'coach')).toBe(`/golf/dashboard/qualifiers/${PID}/selection`);
    expect(go('rounds/new', 'coach')).toBe('/golf/dashboard/rounds');
    expect(go('rounds/recover', 'coach', 'from=submit')).toBe('/golf/dashboard/rounds');
    expect(go('classes', 'coach')).toBe('/golf/dashboard');
  });

  it('carries only the values it names, and only when they are the right shape', () => {
    expect(go('intelligence', 'coach', `player=${PID}&view=players`)).toBe(`/golf/dashboard/coachhelm?player=${PID}`);
    expect(go('intelligence', 'coach', 'view=chat')).toBe('/golf/dashboard/coachhelm?view=ask');
    expect(go('intelligence', 'coach', 'player=//evil.example')).toBe('/golf/dashboard/coachhelm');
    expect(go('coachhelm/chat', 'coach', 'c=c1&q=Who+putts+best%3F&next=/x')).toBe('/golf/dashboard/coachhelm?view=ask&c=c1&q=Who+putts+best%3F');
  });

  it("leaves a coach's own pages, and a roster address that is no id, alone", () => {
    for (const p of ['whats-new', 'live', 'recruiting', 'qualifiers/new', 'tournaments/new', 'practice/drills', 'practice/plan/p1/edit', 'rounds', 'roster', 'roster/nobody']) {
      expect(go(p, 'coach'), p).toBeNull();
    }
  });
});

it('the proxy reads who is asking only on these addresses', () => {
  expect(isGolfOldAddress('/golf/dashboard/team/')).toBe(true);
  expect(isGolfOldAddress(`/golf/dashboard/roster/${PID}`)).toBe(true);
  for (const p of ['', '/team-hub', '/stats', '/messages', '/rounds', `/rounds/${PID}`, '/calendar']) expect(isGolfOldAddress(`/golf/dashboard${p}`), p).toBe(false);
});

describe('golfRedirectRole', () => {
  it('is the one profile there is, and with both the one that finished setting up', () => {
    const done = { onboarding_completed: true };
    const not = { onboarding_completed: false };
    expect(golfRedirectRole({ coach: null, player: not })).toBe('player');
    expect(golfRedirectRole({ coach: not, player: null })).toBe('coach');
    expect(golfRedirectRole({ coach: not, player: done })).toBe('player');
    expect(golfRedirectRole({ coach: done, player: done })).toBe('coach');
    expect(golfRedirectRole({ coach: not, player: not })).toBeNull();
    expect(golfRedirectRole({ coach: null, player: null })).toBeNull();
  });
});

it('a query value is an id or a short plain text, or nothing', () => {
  const q = new URLSearchParams({ id: 'a-1_b', bad: 'a/b', text: '  hello ', ctl: 'a\u0007b', long: 'x'.repeat(1001) });
  expect(aliasId(q, 'id')).toBe('a-1_b');
  expect(aliasId(q, 'bad')).toBeNull();
  expect(aliasText(q, 'text')).toBe('hello');
  expect(aliasText(q, 'ctl')).toBeNull();
  expect(aliasText(q, 'long')).toBeNull();
});
