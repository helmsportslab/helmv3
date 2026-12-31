import { beforeEach, describe, expect, it, vi } from 'vitest';

/** I-6: a photo of any size can be added during setup. The upload sends what `shrinkPhoto` made, never the original. */
const upload = vi.hoisted(() => vi.fn(async (path: string, _file: File, _options: unknown) => ({ data: { path }, error: null })));
const shrinkPhoto = vi.hoisted(() => vi.fn());
vi.mock('@/lib/storage/shrink-photo', () => ({ shrinkPhoto }));
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    auth: { getSession: async () => ({ data: { session: { user: { id: 'u1' } } }, error: null }) },
    storage: { from: () => ({ upload, getPublicUrl: (path: string) => ({ data: { publicUrl: `https://example.test/${path}` } }) }) },
  }),
}));
vi.mock('@/app/golf/actions/auth', () => ({}));
vi.mock('@/app/golf/actions/onboarding', () => ({}));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn() }));

import { uploadPhoto } from '../writes';

beforeEach(() => vi.clearAllMocks());

describe('adding a photo during setup', () => {
  it('uploads the photo made to fit, under its own kind', async () => {
    const small = new File(['small'], 'IMG_1.jpg', { type: 'image/jpeg' });
    shrinkPhoto.mockResolvedValue(small);
    const r = await uploadPhoto(new File(['large'], 'IMG_1.HEIC', { type: 'image/heic' }));
    expect(r).toEqual({ ok: true, url: expect.stringMatching(/u1\/avatar-\d+\.jpg$/) });
    expect(upload.mock.calls[0]![1]).toBe(small);
  });

  it('says so and uploads nothing when the photo cannot be opened', async () => {
    shrinkPhoto.mockResolvedValue(null);
    const r = await uploadPhoto(new File(['x'], 'x.heic', { type: 'image/heic' }));
    expect(r).toEqual({ ok: false, error: 'We couldn’t open that photo. Choose a JPG, PNG or WebP image.' });
    expect(upload).not.toHaveBeenCalled();
  });

  it('a photo the browser never finishes opening ends too', async () => {
    vi.useFakeTimers();
    try {
      shrinkPhoto.mockReturnValue(new Promise<never>(() => {}));
      const answer = uploadPhoto(new File(['large'], 'IMG_1.jpg', { type: 'image/jpeg' }));
      const slow = new Promise((r) => setTimeout(() => r('still waiting'), 60_001));
      await vi.advanceTimersByTimeAsync(60_001);
      expect(await Promise.race([answer, slow])).toEqual({ ok: false, error: 'That photo didn’t upload. Try again, or skip it for now.' });
    } finally {
      vi.useRealTimers();
    }
  });

  it('an upload that never answers ends, so the person can try again or go on without it', async () => {
    vi.useFakeTimers();
    try {
      shrinkPhoto.mockResolvedValue(new File(['small'], 'IMG_1.jpg', { type: 'image/jpeg' }));
      upload.mockReturnValueOnce(new Promise<never>(() => {}));
      const answer = uploadPhoto(new File(['large'], 'IMG_1.jpg', { type: 'image/jpeg' }));
      await vi.advanceTimersByTimeAsync(60_000);
      expect(await answer).toEqual({ ok: false, error: 'That photo didn’t upload. Try again, or skip it for now.' });
    } finally {
      vi.useRealTimers();
    }
  });
});
