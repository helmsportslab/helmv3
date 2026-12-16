import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/auth/session', () => ({ getGolfSessionProfile: vi.fn() }));
vi.mock('@/lib/flags', () => ({ isFlagEnabled: vi.fn() }));
vi.mock('../team', () => ({ resolveClubhouseTeam: vi.fn() }));
vi.mock('../../data/qualifiers', () => ({ loadQualifierDetail: vi.fn(), loadQualifierForm: vi.fn(), loadQualifierList: vi.fn(), loadQualifierSelection: vi.fn() }));
vi.mock('../../data/live-rounds', () => ({ loadLiveRounds: vi.fn(async () => ({ lanes: [], error: false })) }));

import { getGolfSessionProfile } from '@/lib/auth/session';
import { isFlagEnabled } from '@/lib/flags';
import { loadQualifierDetail } from '../../data/qualifiers';
import { ClubhouseQualifiersRoute, type ChQScreens } from '../qualifiers';
import { resolveClubhouseTeam } from '../team';

const Q = '33333333-3333-4333-8333-333333333333';
const ME = '11111111-1111-4111-8111-111111111111';
type El = { type: unknown; props: Record<string, unknown> };
const Detail = function Detail() {
  return null;
};
const screens = { detail: Detail } as unknown as ChQScreens;

const as = (role: 'coach' | 'player') => {
  vi.mocked(getGolfSessionProfile).mockResolvedValue({ coach: role === 'coach' ? { id: 'c1' } : null, player: role === 'player' ? { id: ME } : null } as never);
  vi.mocked(resolveClubhouseTeam).mockResolvedValue((role === 'coach' ? { role, teamId: 't1', coachId: 'c1' } : { role, teamId: 't1', playerId: ME }) as never);
};

beforeEach(() => {
  vi.mocked(loadQualifierDetail).mockReset().mockResolvedValue({ id: Q, name: 'Q', secondary: Promise.resolve({}) } as never);
  vi.mocked(isFlagEnabled).mockReset();
});

/** clubhouse_qualifier_board_v2 is read here, server side, and reaches the detail screen as `boardV2`; only a coach can get it. */
describe('the qualifier detail route and clubhouse_qualifier_board_v2', () => {
  it('flag on, coach: the detail screen is told to draw Zones + Race, and the flag read is the registered one', async () => {
    as('coach');
    vi.mocked(isFlagEnabled).mockReturnValue(true);
    const el = (await ClubhouseQualifiersRoute({ view: 'detail', id: Q, screens })) as unknown as El;
    expect(el.type).toBe(Detail);
    expect(el.props.boardV2).toBe(true);
    expect(vi.mocked(isFlagEnabled)).toHaveBeenCalledWith('clubhouse_qualifier_board_v2');
  });

  it('flag off, coach: today’s page', async () => {
    as('coach');
    vi.mocked(isFlagEnabled).mockReturnValue(false);
    const el = (await ClubhouseQualifiersRoute({ view: 'detail', id: Q, screens })) as unknown as El;
    expect(el.props.boardV2).toBe(false);
  });

  it('flag on, player: still today’s page (the board is the coach’s)', async () => {
    as('player');
    vi.mocked(isFlagEnabled).mockReturnValue(true);
    const el = (await ClubhouseQualifiersRoute({ view: 'detail', id: Q, screens })) as unknown as El;
    expect(el.props.boardV2).toBe(false);
  });
});
