import qrcode from 'qrcode-generator';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { APP_STORE_CODE, APP_STORE_URL, appPlace } from '../lib/app-store';

afterEach(() => vi.unstubAllGlobals());

describe('the app in the App Store', () => {
  it('the drawn code is the code of the store address', () => {
    const qr = qrcode(0, 'M');
    qr.addData(APP_STORE_URL);
    qr.make();
    expect(APP_STORE_CODE.size).toBe(qr.getModuleCount());
    const drawn = Array.from({ length: APP_STORE_CODE.size }, () => Array<boolean>(APP_STORE_CODE.size).fill(false));
    for (const [, x, y, w] of APP_STORE_CODE.path.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)) for (let i = 0; i < Number(w); i++) drawn[Number(y)]![Number(x) + i] = true;
    expect(drawn).toEqual(drawn.map((row, r) => row.map((_, c) => qr.isDark(r, c))));
  });

  it.each([
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15', 0, 'computer'],
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15', 5, 'iphone'],
    ['Mozilla/5.0 (Linux; Android 16) Chrome/143.0 Mobile Safari/537.36', 5, 'other'],
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) Mobile/15E148 HelmSportsLabsApp', 5, 'app'],
  ])('%s with %i touch points is %s', (ua, touch, place) => {
    vi.stubGlobal('navigator', { userAgent: ua, maxTouchPoints: touch });
    expect(appPlace()).toBe(place);
  });
});
