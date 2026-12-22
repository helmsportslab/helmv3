import { describe, expect, it } from 'vitest';
import { photoSrc } from '../photo-address';

const OWNER = '11111111-1111-4111-8111-111111111111';
const STORED = `https://example.supabase.co/storage/v1/object/public/avatars/${OWNER}/avatar-1.jpg`;

describe('photoSrc', () => {
  it('reads a stored profile photo through the app, which asks for a sign-in', () => {
    expect(photoSrc(STORED)).toBe(`/api/golf/photo/${OWNER}/avatar-1.jpg`);
    expect(photoSrc(`${STORED}?t=123`)).toBe(`/api/golf/photo/${OWNER}/avatar-1.jpg`);
  });

  it('keeps a file name that needed escaping escaped, once', () => {
    expect(photoSrc(`https://example.supabase.co/storage/v1/object/public/avatars/${OWNER}/avatar-1.my%20photo`)).toBe(`/api/golf/photo/${OWNER}/avatar-1.my%20photo`);
    expect(photoSrc(`https://example.supabase.co/storage/v1/object/public/avatars/${OWNER}/avatar-1.100%`)).toBe(`/api/golf/photo/${OWNER}/avatar-1.100%25`);
  });

  it('leaves every other address as it is', () => {
    for (const other of ['blob:https://app/1', 'https://example.com/me.jpg', `https://example.supabase.co/storage/v1/object/public/course-images/${OWNER}/a.jpg`, `/api/golf/photo/${OWNER}/avatar-1.jpg`]) {
      expect(photoSrc(other)).toBe(other);
    }
  });
});
