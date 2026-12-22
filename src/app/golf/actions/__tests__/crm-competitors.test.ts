import { beforeEach, describe, expect, it, vi } from 'vitest';

type Result = { data?: unknown; error?: { message: string } | null };
const mocks = vi.hoisted(() => ({
  role: 'admin',
  createAdminClient: vi.fn(),
  results: {} as Record<string, Result[]>,
  calls: [] as Array<{ table: string; method: string; args: unknown[] }>,
}));

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(async () => {}), logServerException: vi.fn(async () => {}) }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'user-1' } } }) },
    from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { role: mocks.role }, error: null }) }) }) }),
  }),
}));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: mocks.createAdminClient }));

import {
  forgetSchoolName, getCompetitors, getProductProfile, getSchoolProof, importResearch, keepSchoolAnswer, removeSchoolAnswer, saveSchoolAnswer, saveSchoolNames,
} from '../crm-competitors';

function from(table: string) {
  const chain: Record<string, unknown> = {};
  for (const method of ['select', 'eq', 'in', 'ilikeAnyOf', 'order', 'range', 'update', 'upsert', 'delete', 'single', 'maybeSingle']) {
    chain[method] = (...args: unknown[]) => {
      mocks.calls.push({ table, method, args });
      return chain;
    };
  }
  chain.then = (resolve: (r: Result) => unknown) => Promise.resolve(mocks.results[table]?.shift() ?? { data: null, error: null }).then(resolve);
  return chain;
}
const rpc = vi.fn();
const args = (table: string, method: string) => mocks.calls.filter((c) => c.table === table && c.method === method).map((c) => c.args);
const upserted = (table: string) => args(table, 'upsert').map(([row]) => row);

beforeEach(() => {
  mocks.role = 'admin';
  mocks.results = {};
  mocks.calls = [];
  rpc.mockReset();
  mocks.createAdminClient.mockReset().mockReturnValue({ from, rpc });
});

const answer = { school: 'State University', productId: 'clippd', answer: 'uses', cameFrom: 'coach' } as const;

describe('what schools use', () => {
  it('never opens the service-role client for someone who is not an admin', async () => {
    mocks.role = 'coach';
    const calls = [
      () => getCompetitors(), () => getProductProfile('clippd'), () => getSchoolProof(['State']), () => saveSchoolAnswer(answer), () => keepSchoolAnswer('State', 'clippd'),
      () => removeSchoolAnswer('State', 'clippd'), () => saveSchoolNames([{ found: 'USC', school: null }]), () => forgetSchoolName('USC'), () => importResearch(new FormData()),
    ];
    for (const call of calls) await expect(call()).rejects.toThrow('Forbidden');
    expect(mocks.createAdminClient).not.toHaveBeenCalled();
  });

  it('fails instead of reading as empty when any part can’t be loaded', async () => {
    mocks.results = { crm_competitors: [{ data: [], error: null }], crm_school_names: [{ data: [], error: null }], v_crm_school_uses: [{ data: null, error: { message: 'timeout' } }] };
    await expect(getCompetitors()).rejects.toThrow('What schools use');
  });

  it('saves an answer under the school a joined spelling stands for', async () => {
    mocks.results = { crm_school_names: [{ data: { school_name: 'University of Findlay' }, error: null }], crm_school_answers: [{ error: null }] };
    expect(await saveSchoolAnswer({ ...answer, school: 'Findlay University', said: '  ' })).toEqual({ error: null });
    expect(upserted('crm_school_answers')).toEqual([expect.objectContaining({ school_key: 'university of findlay', competitor_id: 'clippd', answer: 'uses', said: null, came_from: 'coach', answered_by: 'user-1' })]);
  });

  it('keeps what a coach said, and the other team, when someone there is marked lost to the same product', async () => {
    mocks.results = { crm_school_answers: [{ data: { program: 'mens', said: 'Signed for a year' }, error: null }, { error: null }] };
    expect(await saveSchoolAnswer({ ...answer, cameFrom: 'deal', program: 'womens', said: null })).toEqual({ error: null });
    expect(upserted('crm_school_answers')).toEqual([expect.objectContaining({ program: 'both', said: 'Signed for a year', came_from: 'deal' })]);
  });

  it('says so when an answer doesn’t save', async () => {
    mocks.results = { crm_school_answers: [{ error: { message: 'no' } }] };
    expect((await saveSchoolAnswer(answer)).error).toContain('didn’t save');
    expect((await saveSchoolAnswer({ ...answer, said: 'x'.repeat(2001) })).error).toContain('2,000 characters');
  });

  it('matches a name without ever writing to a coach', async () => {
    mocks.results = { crm_school_names: [{ data: null, error: null }, { error: null }, { data: [], error: null }], crm_school_answers: [{ data: [{ id: 'a1', school_key: 'usc', competitor_id: 'clippd' }], error: null }] };
    expect(await saveSchoolNames([{ found: 'USC', school: 'University of Southern California' }])).toEqual({ error: null });
    expect(upserted('crm_school_names')).toEqual([expect.objectContaining({ found_key: 'usc', school_name: 'University of Southern California' })]);
    expect(args('crm_school_answers', 'update')).toEqual([[{ school_key: 'university of southern california', school_name: 'University of Southern California' }]]);
    expect(mocks.calls.some((c) => c.table === 'crm_coaches')).toBe(false);
  });

  it('counts a file without saving it, and saves only when told to', async () => {
    const counts = { products_new: 1, products_gone: 0, proofs_in_file: 1, proofs_new: 1, proofs_changed: 0, proofs_gone: 0 };
    rpc.mockResolvedValue({ data: counts, error: null });
    const file = {
      version: 1,
      products: [{ id: 'rival', name: 'Rival', short_name: 'Rival', company: null, kind: 'app', closeness: 4, price_line: null, profile: {} }],
      proofs: [{ competitor_id: 'rival', school_name: 'State', division: null, program: 'mens', summary: 'Says so', evidence_type: null, evidence_on: null, evidence_exact: null, evidence_date_text: null, status: 'current', confidence: 'low', source_url: 'https://example.edu', page_opened: false }],
    };
    const form = new FormData();
    form.set('file', new Blob([JSON.stringify(file)]));
    expect(await importResearch(form)).toEqual({ counts, error: null });
    form.set('apply', 'yes');
    await importResearch(form);
    expect(rpc.mock.calls.map(([, input]) => input.p_apply)).toEqual([false, true]);

    form.set('file', new Blob(['not json']));
    expect((await importResearch(form)).error).toContain('isn’t a research file');
    expect(rpc).toHaveBeenCalledTimes(2);
  });
});
