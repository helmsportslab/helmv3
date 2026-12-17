import { afterEach, describe, expect, it, vi } from 'vitest';
import { chCanShare, chShareOrCopy } from '../native-share';

const DATA = { title: 'Join Tigers on GolfHelm', text: 'Join with code ABCD-1234', url: 'https://example.test/golf/join/ABCD-1234' };

function stubShare(impl: ((d: ShareData) => Promise<void>) | undefined) {
  Object.defineProperty(navigator, 'share', { value: impl, configurable: true, writable: true });
}

afterEach(() => {
  stubShare(undefined);
});

describe('the native share sheet with a copy fallback (chShareOrCopy)', () => {
  it('opens the system sheet with the title, text and link, and copies nothing', async () => {
    const share = vi.fn(async () => {});
    stubShare(share);
    const copy = vi.fn();
    expect(chCanShare()).toBe(true);
    await expect(chShareOrCopy(DATA, copy)).resolves.toBe('shared');
    expect(share).toHaveBeenCalledWith({ title: DATA.title, text: DATA.text, url: DATA.url });
    expect(copy).not.toHaveBeenCalled();
  });

  it('stays silent when the person closes the sheet (AbortError)', async () => {
    stubShare(vi.fn(async () => {
      throw new DOMException('Share canceled', 'AbortError');
    }));
    const copy = vi.fn();
    await expect(chShareOrCopy(DATA, copy)).resolves.toBe('cancelled');
    expect(copy).not.toHaveBeenCalled();
  });

  it('falls back to the copy when the sheet refuses for any other reason', async () => {
    stubShare(vi.fn(async () => {
      throw new DOMException('Not allowed', 'NotAllowedError');
    }));
    const copy = vi.fn();
    const refused = vi.fn();
    await expect(chShareOrCopy(DATA, copy, refused)).resolves.toBe('copied');
    expect(copy).toHaveBeenCalledTimes(1);
    expect(refused).toHaveBeenCalledWith(expect.objectContaining({ name: 'NotAllowedError' }));
  });

  it('copies where there is no share sheet at all', async () => {
    stubShare(undefined);
    const copy = vi.fn(async () => {});
    expect(chCanShare()).toBe(false);
    await expect(chShareOrCopy({ title: 't', url: 'https://example.test' }, copy)).resolves.toBe('copied');
    expect(copy).toHaveBeenCalledTimes(1);
  });
});
