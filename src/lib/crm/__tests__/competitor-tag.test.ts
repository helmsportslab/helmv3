import { describe, expect, it, vi } from 'vitest';
import { lacksCompetitor, withCompetitor } from '../competitor-tag';

type Answer = { data: unknown; error: { message: string } | null };
function clientOf(tables: Record<string, Answer>) {
  const from = vi.fn((table: string) => {
    const chain: Record<string, unknown> = {};
    for (const method of ['select', 'in', 'eq']) chain[method] = () => chain;
    chain.then = (resolve: (a: Answer) => unknown) => Promise.resolve(tables[table]!).then(resolve);
    return chain;
  });
  return { from };
}
const ok = (data: unknown): Answer => ({ data, error: null });
const words = { subject: 'Beside {competitor|what you use now}', body: 'Hi' };
const use = (school: string, id: string) => ({ school_key: school, competitor_id: id, word: 'confirmed', found_word: 'confirmed', programs: ['mens'], sure_programs: ['mens'], answer: null, answer_program: null });
const products = ok([{ id: 'clippd', kind: 'app', short_name: 'Clippd' }, { id: 'decade', kind: 'app', short_name: 'DECADE' }]);

describe('withCompetitor', () => {
  it('reads nothing when the email doesn’t use the tag', async () => {
    const client = clientOf({});
    expect(await withCompetitor(client, { subject: 'Hi {last_name}', body: '' }, [{ school: 'State', program: 'mens' }])).toEqual([{ school: 'State', program: 'mens' }]);
    expect(client.from).not.toHaveBeenCalled();
  });

  it('fills in the one confirmed golf app, through a spelling he joined', async () => {
    const client = clientOf({
      crm_school_names: ok([{ found_key: 'findlay university', school_name: 'University of Findlay' }]),
      v_crm_school_uses: ok([use('university of findlay', 'clippd'), use('both', 'clippd'), use('both', 'decade')]),
      crm_competitors: products,
    });
    const read = await withCompetitor(client, words, [{ school: 'Findlay University', program: 'mens' }, { school: 'Findlay University', program: 'womens' }, { school: 'Both', program: 'mens' }, { school: 'Nothing known', program: 'mens' }]);
    expect(read.map((c) => c.competitor)).toEqual(['Clippd', null, null, null]);
  });

  it('says when an email would go with a hole where the app goes', () => {
    expect(lacksCompetitor({ subject: 'Leaving {competitor}?', body: '' }, {})).toBe(true);
    expect(lacksCompetitor({ subject: 'Leaving {competitor}?', body: '' }, { competitor: 'Clippd' })).toBe(false);
    expect(lacksCompetitor(words, {})).toBe(false);
  });

  it('stops the email when it can’t be read', async () => {
    const client = clientOf({ crm_school_names: { data: null, error: { message: 'offline' } } });
    await expect(withCompetitor(client, words, [{ school: 'State' }])).rejects.toThrow('offline');
  });
});
