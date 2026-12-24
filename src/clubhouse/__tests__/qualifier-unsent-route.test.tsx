import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/** Who gets "Not sent in" on a qualifier's page (RND-C19): coaches only, and never for a player who is out of the field. */
vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock('@/lib/auth/session', () => ({ getGolfSessionProfile: async () => ({}) }));
const team = vi.hoisted(() => vi.fn());
vi.mock('../routes/team', () => ({ resolveClubhouseTeam: team }));
const unsent = vi.hoisted(() => vi.fn());
vi.mock('../data/qualifier-unsent', () => ({ loadQualifierUnsent: unsent }));
const detail = vi.hoisted(() => vi.fn());
vi.mock('../data/qualifiers', () => ({ loadQualifierDetail: detail, loadQualifierForm: vi.fn(), loadQualifierList: vi.fn(), loadQualifierSelection: vi.fn() }));
vi.mock('../data/live-rounds', () => ({ loadLiveRounds: async () => ({ lanes: [], error: false }) }));

import { ClubhouseQualifiersRoute } from '../routes/qualifiers';

const ID = '10000000-0000-4000-8000-000000000001';
const Detail = (() => null) as never;
const page = async () => (await ClubhouseQualifiersRoute({ screens: { detail: Detail }, view: 'detail', id: ID })) as ReactElement<{ unsent?: Array<{ id: string }> | null }>;

beforeEach(() => {
  unsent.mockReset().mockResolvedValue([{ id: 'r1', playerId: 'p1' }, { id: 'r2', playerId: 'p2' }]);
  detail.mockReset().mockResolvedValue({ id: ID, board: { rows: [{ playerId: 'p1' }], out: [{ playerId: 'p2' }] }, secondary: Promise.resolve(null) });
});

describe('the qualifier page and rounds not sent in', () => {
  it('a coach gets the field’s, without a player who withdrew', async () => {
    team.mockResolvedValue({ role: 'coach', teamId: 't1', coachId: 'c1' });
    expect((await page()).props.unsent).toEqual([{ id: 'r1', playerId: 'p1' }]);
    expect(unsent).toHaveBeenCalledWith({ teamId: 't1', qualifierId: ID });
  });

  it('a failed read reaches the page as null, not as none', async () => {
    team.mockResolvedValue({ role: 'coach', teamId: 't1', coachId: 'c1' });
    unsent.mockResolvedValue(null);
    expect((await page()).props.unsent).toBeNull();
  });

  it('a player’s page never reads them', async () => {
    team.mockResolvedValue({ role: 'player', teamId: 't1', playerId: 'p1' });
    expect((await page()).props.unsent).toBeUndefined();
    expect(unsent).not.toHaveBeenCalled();
  });
});
