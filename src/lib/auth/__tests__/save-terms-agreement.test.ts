import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/** What a new account agreed to is saved by the server, and a sign-up never waits on it or fails for it. */

const insert = vi.fn(async (_row: Record<string, unknown>): Promise<{ error: { code?: string; message: string } | null }> => ({ error: null }));
const from = vi.fn((_table: string) => ({ insert }));
const logServerError = vi.fn(async (..._args: unknown[]) => undefined);

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from }) }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: (...args: unknown[]) => logServerError(...args) }));

import { PRIVACY_POLICY, TERMS } from '@/lib/legal/versions';
import { saveTermsAgreement } from '../save-terms-agreement';

describe('saveTermsAgreement', () => {
  beforeEach(() => { vi.clearAllMocks(); insert.mockResolvedValue({ error: null }); });

  it('saves the current terms and privacy policy for that account', async () => {
    await saveTermsAgreement('new', 'test');
    expect(from).toHaveBeenCalledWith('golf_terms_agreements');
    expect(insert).toHaveBeenCalledWith({ user_id: 'new', terms_version: TERMS.version, privacy_version: PRIVACY_POLICY.version });
    expect(logServerError).not.toHaveBeenCalled();
  });

  it.each(['42P01', 'PGRST205', '23503'])('says nothing when there is no table yet or no such account (%s)', async (code) => {
    insert.mockResolvedValue({ error: { code, message: 'no' } });
    await saveTermsAgreement('new', 'test');
    expect(logServerError).not.toHaveBeenCalled();
  });

  it('reports any other failure and still lets the sign-up go on', async () => {
    insert.mockResolvedValueOnce({ error: { code: '57014', message: 'timeout' } });
    await expect(saveTermsAgreement('new', 'test')).resolves.toBeUndefined();
    insert.mockRejectedValueOnce(new Error('down'));
    await expect(saveTermsAgreement('new', 'test')).resolves.toBeUndefined();
    expect(logServerError).toHaveBeenCalledTimes(2);
  });
});

describe('the dates on the two pages', () => {
  it.each([['terms', 'TERMS', TERMS], ['privacy', 'PRIVACY_POLICY', PRIVACY_POLICY]] as const)('the %s page prints the version that is saved', (page, name, version) => {
    const source = readFileSync(join(process.cwd(), `src/app/(legal)/${page}/page.tsx`), 'utf8');
    expect(source).toContain(`Last updated: {${name}.shown}`);
    const shown = new Date(`${version.version}T12:00:00Z`).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
    expect(version.shown).toBe(shown);
  });
});
