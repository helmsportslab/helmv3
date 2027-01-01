import { beforeEach, describe, expect, it, vi } from 'vitest';

const at = vi.hoisted(() => ({ teamId: 't1' }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/auth/session', () => ({ getGolfSessionProfile: async () => ({ coach: { id: 'c' } }) }));
vi.mock('../team', () => ({ resolveClubhouseTeam: async () => ({ role: 'coach' }) }));
vi.mock('../../data/tournaments', async (original) => {
  const failed = async () => ({ kind: 'failed' });
  return Object.fromEntries(Object.keys(await original<object>()).map((k) => [k, k === 'tourContext' ? async () => ({ teamId: at.teamId, playerId: null }) : failed]));
});

import { ClubhouseTournamentsRoute } from '../tournaments';

const ID = '201242c8-55f2-4fb0-8307-1816f7b7a892';
const key = async (view: 'home' | 'desk' | 'live', search = {}) => {
  const el = (await ClubhouseTournamentsRoute({ view, id: view === 'home' ? undefined : ID, search })) as React.ReactElement<{ id: string; failed: boolean }>;
  expect(el.props.failed).toBe(true);
  return el.props.id;
};

/** What a failed re-read may keep on screen (KeepGood): the same page of the same team, never another one's. */
describe('what a failed re-read keeps', () => {
  beforeEach(() => void (at.teamId = 't1'));

  it('never one team’s page under another team', async () => {
    const one = await key('home');
    expect(await key('home')).toBe(one);
    at.teamId = 't2';
    expect(await key('home')).not.toBe(one);
  });

  it('the event page when a round is picked on it, and never another round of the live page', async () => {
    expect(await key('desk', { round: '2' })).toBe(await key('desk', { tab: 'counted' }));
    expect(await key('live', { round: '2' })).not.toBe(await key('live', { round: '1' }));
  });
});
