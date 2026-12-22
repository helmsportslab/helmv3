import { expect, it, vi } from 'vitest';
import { placeOfSchool } from '../school-place';

const answer = vi.fn();
const asked = vi.fn();
const query: Record<string, unknown> = { limit: answer };
for (const step of ['select', 'neq', 'order']) query[step] = () => query;
query.ilike = (_column: string, value: string) => { asked(value); return query; };
const admin = { from: () => query } as unknown as Parameters<typeof placeOfSchool>[0];

it('takes the conference and division of a coach already there', async () => {
  answer.mockResolvedValue({ data: [{ conference: 'ODAC', division: 'NAIA' }], error: null });
  expect(await placeOfSchool(admin, ' 100% Golf ')).toEqual({ conference: 'ODAC', division: 'NAIA' });
  expect(asked).toHaveBeenCalledWith('100\\% Golf');
});

it('still gives a lead somewhere to go when nobody is, or the look-up fails', async () => {
  const unknown = { conference: 'Unknown', division: 'D3' };
  answer.mockResolvedValue({ data: [], error: null });
  expect(await placeOfSchool(admin, 'Lakeside')).toEqual(unknown);
  answer.mockRejectedValue(new Error('down'));
  expect(await placeOfSchool(admin, 'Lakeside')).toEqual(unknown);
  expect(await placeOfSchool(admin, '  ')).toEqual(unknown);
});
