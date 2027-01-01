import { describe, expect, it, vi } from 'vitest';

vi.mock('@/app/golf/actions/announcements', () => ({ createEnrichedAnnouncement: vi.fn(async () => ({ success: true, data: { announcementId: 'a1' } })) }));

import { executeAnnouncement } from '../action-planners';

/**
 * Full check, 31 Dec 2026: the receipt read "Bus time sent to 3 players. 2 players told", because this line counted a player with no
 * account. Who was told is the receipt's own line; this one says only that it is sent.
 */
describe('a posted team update', () => {
  it('names the update and leaves the count to the line that knows who was told', async () => {
    const receipt = await executeAnnouncement({ title: 'Bus time', body: 'The bus leaves at seven.', recipient_ids: ['p1', 'p2', 'p3'], recipient_names: ['A', 'B', 'C'] } as never);
    expect(receipt).toMatchObject({ status: 'completed', summary: 'Bus time is sent.' });
    expect(receipt.created[0]).toMatchObject({ id: 'a1', label: 'Bus time' });
  });
});
