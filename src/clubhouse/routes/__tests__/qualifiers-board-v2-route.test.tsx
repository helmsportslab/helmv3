import { beforeEach, describe, expect, it, vi } from 'vitest';

const jar = vi.hoisted(() => new Map<string, string>());
vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined) }) }));
vi.mock('@/lib/auth/session', () => ({ getGolfSessionProfile: vi.fn() }));
vi.mock('../team', () => ({ resolveClubhouseTeam: vi.fn() }));
vi.mock('../../data/qualifiers', () => ({ loadQualifierDetail: vi.fn(), loadQualifierForm: vi.fn(), loadQualifierList: vi.fn(), loadQualifierSelection: vi.fn() }));
vi.mock('../../data/live-rounds', () => ({ loadLiveRounds: vi.fn(async () => ({ lanes: [], error: false })) }));
vi.mock('../../data/qualifier-unsent', () => ({ loadQualifierUnsent: vi.fn(async () => []) }));

import { getGolfSessionProfile } from '@/lib/auth/session';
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
  jar.clear();
});

/** The coach's phone board is the detail screen's `boardV2`, set here on the server from the role alone: no flag. */
describe('the qualifier detail route and the coach board', () => {
  it('coach: the detail screen is told to draw Zones + Race', async () => {
    as('coach');
    const el = (await ClubhouseQualifiersRoute({ view: 'detail', id: Q, screens })) as unknown as El;
    expect(el.type).toBe(Detail);
    expect(el.props.boardV2).toBe(true);
  });

  it('coach: the device’s last-seen cookie for this qualifier reaches the screen, and no other qualifier’s', async () => {
    as('coach');
    jar.set(`ch_qv2_${Q}`, '11111111.0badf00d');
    jar.set('ch_qv2_someone-else', '11111111.deadbeef');
    const el = (await ClubhouseQualifiersRoute({ view: 'detail', id: Q, screens })) as unknown as El;
    expect(el.props.seenHint).toBe('11111111.0badf00d');
    jar.clear();
    const bare = (await ClubhouseQualifiersRoute({ view: 'detail', id: Q, screens })) as unknown as El;
    expect(bare.props.seenHint).toBeNull();
  });

  it('player: still today’s page (the board is the coach’s), and no cookie is read', async () => {
    as('player');
    jar.set(`ch_qv2_${Q}`, '11111111.0badf00d');
    const el = (await ClubhouseQualifiersRoute({ view: 'detail', id: Q, screens })) as unknown as El;
    expect(el.props.boardV2).toBe(false);
    expect(el.props.seenHint).toBeNull();
  });
});
