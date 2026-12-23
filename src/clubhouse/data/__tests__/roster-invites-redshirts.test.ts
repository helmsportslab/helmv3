/**
 * @vitest-environment node
 *
 * The two reads added with the held file 20261223210000: the invites still waiting (roster-23) and the redshirts
 * (roster-20). Both read as "none" until that file is applied, so Roster loads either way.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const log = vi.hoisted(() => ({ chLogServer: vi.fn() }));
vi.mock('../../lib/track-server', () => log);
const own = vi.hoisted(() => ({ readPlayerPrivateFields: vi.fn() }));
vi.mock('@/lib/golf/player-private-fields', () => own);

import { loadWaitingInvites } from '../invites';
import { loadRedshirts } from '../redshirts';

const client = (answer: { data: unknown; error: unknown }) => {
  const c: Record<string, unknown> = { then: (ok: (v: unknown) => unknown) => Promise.resolve(answer).then(ok) };
  for (const k of ['from', 'select', 'eq', 'order']) c[k] = () => c;
  return c as never;
};
// 9 PM on December 22 in New York; already the 23rd in UTC.
const NOW = new Date('2026-12-23T02:00:00Z');
const input = { teamId: 'team-1', playerIds: ['p-1'], now: NOW, tz: 'America/New_York' };
const ROWS = [
  { email: 'eli@x.edu', sent_at: '2026-12-23T01:00:00+00:00' },
  { email: 'mia@x.edu', sent_at: '2026-12-12T15:00:00+00:00' },
];

beforeEach(() => {
  log.chLogServer.mockClear();
  own.readPlayerPrivateFields.mockReset();
  own.readPlayerPrivateFields.mockResolvedValue({ data: new Map(), error: null });
});

describe('loadWaitingInvites', () => {
  it('lists who was invited and when, on the team’s clock; one that went today can’t go again until tomorrow', async () => {
    expect(await loadWaitingInvites(client({ data: ROWS, error: null }), input)).toEqual([
      { email: 'eli@x.edu', sent: 'Sent today', resend: false },
      { email: 'mia@x.edu', sent: 'Sent Dec 12', resend: true },
    ]);
  });

  it('drops an invite once that person is on the team, whatever case their address is in', async () => {
    own.readPlayerPrivateFields.mockResolvedValue({ data: new Map([['p-1', { email: 'Mia@X.edu' }]]), error: null });
    expect((await loadWaitingInvites(client({ data: ROWS, error: null }), input)).map((i) => i.email)).toEqual(['eli@x.edu']);
  });

  it('lists nothing before the table exists, quietly, and does not read anyone’s address', async () => {
    expect(await loadWaitingInvites(client({ data: null, error: { code: 'PGRST205' } }), input)).toEqual([]);
    expect(log.chLogServer).not.toHaveBeenCalled();
    expect(own.readPlayerPrivateFields).not.toHaveBeenCalled();
  });

  it('lists nothing when a read fails, and logs it, rather than naming someone who has joined', async () => {
    expect(await loadWaitingInvites(client({ data: null, error: { code: '57014' } }), input)).toEqual([]);
    own.readPlayerPrivateFields.mockResolvedValue({ data: new Map(), error: { message: 'timeout' } });
    expect(await loadWaitingInvites(client({ data: ROWS, error: null }), input)).toEqual([]);
    expect(log.chLogServer).toHaveBeenCalledTimes(2);
  });
});

describe('loadRedshirts', () => {
  it('gives the team’s redshirts, and offers the choice', async () => {
    expect(await loadRedshirts(client({ data: [{ player_id: 'p-1' }], error: null }), 'team-1', 'roster')).toEqual({ ids: new Set(['p-1']), ready: true });
  });

  it('before the column exists: nobody, the choice is not offered, nothing is logged; another failure is logged', async () => {
    expect(await loadRedshirts(client({ data: null, error: { code: '42703' } }), 'team-1', 'roster')).toEqual({ ids: new Set(), ready: false });
    expect(log.chLogServer).not.toHaveBeenCalled();
    expect((await loadRedshirts(client({ data: null, error: { code: '57014' } }), 'team-1', 'roster')).ready).toBe(false);
    expect(log.chLogServer).toHaveBeenCalledTimes(1);
  });
});
