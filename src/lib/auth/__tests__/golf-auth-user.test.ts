import { beforeEach, describe, expect, it, vi } from 'vitest';

/** A page read asked the auth server who you are on every load (every-page-33). */
const sent = vi.hoisted(() => ({ headers: new Headers() as Headers | null }));
const auth = vi.hoisted(() => ({ getUser: vi.fn(), getClaims: vi.fn(), getSession: vi.fn() }));
vi.mock('react', async (original) => ({ ...(await original<typeof import('react')>()), cache: <T,>(fn: T) => fn }));
vi.mock('next/headers', () => ({
  headers: async () => {
    if (!sent.headers) throw new Error('outside a request');
    return sent.headers;
  },
}));
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ auth }) }));

import { getGolfAuthUser } from '../session';

beforeEach(() => {
  sent.headers = new Headers();
  auth.getClaims.mockReset().mockResolvedValue({ data: { claims: { sub: 'u1', email: 'coach@example.com' } }, error: null });
  auth.getUser.mockReset().mockResolvedValue({ data: { user: { id: 'u1' } }, error: null });
  auth.getSession.mockReset().mockResolvedValue({ data: { session: null } });
});

describe('getGolfAuthUser', () => {
  it('a page read checks the signed pass here and never calls the auth server', async () => {
    expect(await getGolfAuthUser()).toMatchObject({ user: { id: 'u1', email: 'coach@example.com' }, degraded: false });
    expect(auth.getUser).not.toHaveBeenCalled();
  });

  it.each([
    ['a server action', new Headers({ 'next-action': 'abc' })],
    ['a form posted before the script loads', new Headers({ 'content-type': 'multipart/form-data; boundary=x' })],
    ['a request whose headers cannot be read', null],
  ])('%s asks the auth server', async (_name, headers) => {
    sent.headers = headers;
    expect((await getGolfAuthUser()).user?.id).toBe('u1');
    expect(auth.getUser).toHaveBeenCalledTimes(1);
    expect(auth.getClaims).not.toHaveBeenCalled();
  });

  it('a session ended elsewhere is refused where something can change, though its pass has not run out', async () => {
    auth.getUser.mockResolvedValue({ data: { user: null }, error: { name: 'AuthApiError', status: 403, message: 'session not found' } });
    sent.headers = new Headers({ 'next-action': 'abc' });
    expect((await getGolfAuthUser()).user).toBeNull();
  });

  it('a pass that is not valid is signed out', async () => {
    auth.getClaims.mockResolvedValue({ data: null, error: { name: 'AuthInvalidJwtError', status: 400, message: 'invalid' } });
    expect((await getGolfAuthUser()).user).toBeNull();
  });
});
