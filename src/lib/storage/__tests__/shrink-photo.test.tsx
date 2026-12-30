import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PHOTO_LIMIT_BYTES, shrinkPhoto } from '../shrink-photo';

const MB = 1024 * 1024;
const photo = (name: string, type: string, size: number) => {
  const f = new File(['x'], name, { type });
  Object.defineProperty(f, 'size', { value: size });
  return f;
};
/** What the canvas encodes to, by quality. */
let encoded: (quality: number) => number;
const close = vi.fn();
const drawn: { w: number; h: number }[] = [];

beforeEach(() => {
  encoded = () => 300_000;
  drawn.length = 0;
  close.mockClear();
  vi.stubGlobal('createImageBitmap', vi.fn(async () => ({ width: 4032, height: 3024, close })));
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => ({ fillRect() {}, drawImage: (_: unknown, _x: number, _y: number, w: number, h: number) => drawn.push({ w, h }) })) as never);
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (cb, type, q) {
    cb(new Blob([new Uint8Array(encoded(q as number))], { type }));
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('shrinkPhoto', () => {
  it('leaves a photo that already fits untouched', async () => {
    const f = photo('me.png', 'image/png', PHOTO_LIMIT_BYTES);
    expect(await shrinkPhoto(f)).toBe(f);
    expect(createImageBitmap).not.toHaveBeenCalled();
  });

  it('scales a phone photo down, upright, and names it for its new type', async () => {
    const out = await shrinkPhoto(photo('IMG_1.PNG', 'image/png', 9 * MB));
    expect(out).toMatchObject({ name: 'IMG_1.jpg', type: 'image/jpeg', size: 300_000 });
    expect(drawn).toEqual([{ w: 1024, h: 768 }]);
    expect(createImageBitmap).toHaveBeenCalledWith(expect.anything(), { imageOrientation: 'from-image' });
    expect(close).toHaveBeenCalledOnce();
  });

  it('converts a small HEIC, which the bucket would refuse', async () => {
    expect((await shrinkPhoto(photo('IMG_2.heic', 'image/heic', MB)))?.type).toBe('image/jpeg');
  });

  it('drops the quality until it fits, and gives up rather than hand back one that is too big', async () => {
    encoded = (q) => (q > 0.7 ? 3 * MB : MB);
    expect((await shrinkPhoto(photo('a.jpg', 'image/jpeg', 9 * MB)))?.size).toBe(MB);
    encoded = () => 3 * MB;
    expect(await shrinkPhoto(photo('a.jpg', 'image/jpeg', 9 * MB))).toBeNull();
  });

  it('is null when this browser can’t open the file', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn(async () => Promise.reject(new Error('decode'))));
    expect(await shrinkPhoto(photo('a.heic', 'image/heic', MB))).toBeNull();
  });
});
