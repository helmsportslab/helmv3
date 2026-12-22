import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const OWNER = '11111111-1111-4111-8111-111111111111';
const getUser = vi.fn();
const download = vi.fn();
const from = vi.fn(() => ({ download }));
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ auth: { getUser }, storage: { from } }) }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn() }));

import { GET } from '../route';

const ask = (owner = OWNER, file = 'avatar-1.jpg') => GET(new NextRequest(`https://app.test/api/golf/photo/${owner}/${encodeURIComponent(file)}`), { params: Promise.resolve({ owner, file }) });

beforeEach(() => {
  vi.clearAllMocks();
  getUser.mockResolvedValue({ data: { user: { id: 'someone' } }, error: null });
  download.mockResolvedValue({ data: new Blob(['photo'], { type: 'image/jpeg' }), error: null });
});

describe('a profile photo', () => {
  it('is refused to someone who is not signed in, without asking storage', async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: null });
    const res = await ask();
    expect(res.status).toBe(401);
    expect(from).not.toHaveBeenCalled();
  });

  it('is given to someone storage lets read it, and never kept by a shared cache', async () => {
    const res = await ask();
    expect(res.status).toBe(200);
    expect(from).toHaveBeenCalledWith('avatars');
    expect(download).toHaveBeenCalledWith(`${OWNER}/avatar-1.jpg`);
    expect(res.headers.get('content-type')).toBe('image/jpeg');
    expect(res.headers.get('cache-control')).toMatch(/^private/);
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(await res.text()).toBe('photo');
  });

  it('is not found for someone storage refuses, so the answer says nothing about the photo', async () => {
    download.mockResolvedValue({ data: null, error: { message: 'Object not found', statusCode: '404' } });
    expect((await ask()).status).toBe(404);
  });

  it('reads nothing outside one person’s folder', async () => {
    for (const [owner, file] of [['not-an-id', 'a.jpg'], [OWNER, '../other/a.jpg'], [OWNER, '..'], [OWNER, 'a/b.jpg'], [OWNER, 'a\\b.jpg']] as const) {
      expect((await ask(owner, file)).status).toBe(404);
    }
    expect(download).not.toHaveBeenCalled();
  });

  it('serves only pictures', async () => {
    download.mockResolvedValue({ data: new Blob(['<script>'], { type: 'text/html' }), error: null });
    expect((await ask()).status).toBe(404);
  });
});
