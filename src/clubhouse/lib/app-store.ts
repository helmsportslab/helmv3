'use client';

import { useSyncExternalStore } from 'react';
import { isNativeAppUserAgent } from '@/lib/auth/session-idle-shared';
import { isNativeApp } from '@/lib/utils/capacitor';

/** GolfHelm's page in the App Store, where it is listed as Helm Sports Labs. With no country in it, each phone opens its own store. */
export const APP_STORE_URL = 'https://apps.apple.com/app/id6761740758';

/**
 * The scan code of APP_STORE_URL as one path, a square per dark module. The address never changes, so the code is drawn
 * here once and the sign-up pages carry no code library; app-store.test.ts makes it again from the address and compares.
 */
export const APP_STORE_CODE = {
  size: 29,
  path: 'M0 0h7v1h-7zM8 0h4v1h-4zM13 0h1v1h-1zM16 0h1v1h-1zM18 0h1v1h-1zM20 0h1v1h-1zM22 0h7v1h-7zM0 1h1v1h-1zM6 1h1v1h-1zM8 1h2v1h-2zM12 1h1v1h-1zM17 1h1v1h-1zM19 1h1v1h-1zM22 1h1v1h-1zM28 1h1v1h-1zM0 2h1v1h-1zM2 2h3v1h-3zM6 2h1v1h-1zM8 2h1v1h-1zM10 2h1v1h-1zM13 2h4v1h-4zM19 2h2v1h-2zM22 2h1v1h-1zM24 2h3v1h-3zM28 2h1v1h-1zM0 3h1v1h-1zM2 3h3v1h-3zM6 3h1v1h-1zM10 3h2v1h-2zM13 3h2v1h-2zM17 3h1v1h-1zM19 3h2v1h-2zM22 3h1v1h-1zM24 3h3v1h-3zM28 3h1v1h-1zM0 4h1v1h-1zM2 4h3v1h-3zM6 4h1v1h-1zM8 4h5v1h-5zM17 4h3v1h-3zM22 4h1v1h-1zM24 4h3v1h-3zM28 4h1v1h-1zM0 5h1v1h-1zM6 5h1v1h-1zM9 5h4v1h-4zM14 5h1v1h-1zM16 5h3v1h-3zM20 5h1v1h-1zM22 5h1v1h-1zM28 5h1v1h-1zM0 6h7v1h-7zM8 6h1v1h-1zM10 6h1v1h-1zM12 6h1v1h-1zM14 6h1v1h-1zM16 6h1v1h-1zM18 6h1v1h-1zM20 6h1v1h-1zM22 6h7v1h-7zM9 7h1v1h-1zM11 7h3v1h-3zM16 7h1v1h-1zM0 8h1v1h-1zM3 8h7v1h-7zM12 8h1v1h-1zM15 8h1v1h-1zM17 8h1v1h-1zM21 8h1v1h-1zM24 8h1v1h-1zM26 8h3v1h-3zM0 9h1v1h-1zM5 9h1v1h-1zM7 9h1v1h-1zM13 9h1v1h-1zM15 9h2v1h-2zM19 9h1v1h-1zM24 9h1v1h-1zM26 9h2v1h-2zM1 10h1v1h-1zM3 10h6v1h-6zM10 10h1v1h-1zM14 10h5v1h-5zM22 10h1v1h-1zM26 10h1v1h-1zM2 11h2v1h-2zM5 11h1v1h-1zM8 11h1v1h-1zM10 11h3v1h-3zM15 11h1v1h-1zM17 11h3v1h-3zM23 11h3v1h-3zM28 11h1v1h-1zM0 12h1v1h-1zM6 12h1v1h-1zM8 12h2v1h-2zM11 12h1v1h-1zM13 12h3v1h-3zM19 12h2v1h-2zM22 12h1v1h-1zM28 12h1v1h-1zM0 13h3v1h-3zM4 13h2v1h-2zM7 13h6v1h-6zM14 13h2v1h-2zM22 13h7v1h-7zM2 14h1v1h-1zM6 14h1v1h-1zM8 14h2v1h-2zM14 14h2v1h-2zM18 14h2v1h-2zM21 14h2v1h-2zM24 14h1v1h-1zM26 14h1v1h-1zM28 14h1v1h-1zM0 15h3v1h-3zM4 15h2v1h-2zM8 15h7v1h-7zM16 15h1v1h-1zM18 15h2v1h-2zM21 15h2v1h-2zM24 15h1v1h-1zM26 15h1v1h-1zM28 15h1v1h-1zM1 16h1v1h-1zM3 16h1v1h-1zM5 16h5v1h-5zM11 16h1v1h-1zM15 16h2v1h-2zM18 16h3v1h-3zM25 16h1v1h-1zM0 17h1v1h-1zM3 17h1v1h-1zM9 17h1v1h-1zM11 17h2v1h-2zM15 17h2v1h-2zM18 17h2v1h-2zM21 17h1v1h-1zM24 17h1v1h-1zM26 17h2v1h-2zM0 18h2v1h-2zM4 18h5v1h-5zM13 18h4v1h-4zM19 18h1v1h-1zM21 18h5v1h-5zM28 18h1v1h-1zM0 19h4v1h-4zM5 19h1v1h-1zM9 19h2v1h-2zM13 19h1v1h-1zM15 19h2v1h-2zM19 19h1v1h-1zM24 19h3v1h-3zM0 20h2v1h-2zM6 20h3v1h-3zM12 20h2v1h-2zM15 20h1v1h-1zM17 20h1v1h-1zM19 20h9v1h-9zM8 21h1v1h-1zM11 21h1v1h-1zM13 21h1v1h-1zM15 21h4v1h-4zM20 21h1v1h-1zM24 21h2v1h-2zM0 22h7v1h-7zM8 22h2v1h-2zM12 22h2v1h-2zM15 22h6v1h-6zM22 22h1v1h-1zM24 22h2v1h-2zM0 23h1v1h-1zM6 23h1v1h-1zM8 23h1v1h-1zM10 23h1v1h-1zM12 23h2v1h-2zM15 23h1v1h-1zM17 23h1v1h-1zM19 23h2v1h-2zM24 23h1v1h-1zM27 23h1v1h-1zM0 24h1v1h-1zM2 24h3v1h-3zM6 24h1v1h-1zM8 24h4v1h-4zM13 24h1v1h-1zM15 24h1v1h-1zM19 24h7v1h-7zM28 24h1v1h-1zM0 25h1v1h-1zM2 25h3v1h-3zM6 25h1v1h-1zM8 25h1v1h-1zM10 25h6v1h-6zM18 25h4v1h-4zM23 25h1v1h-1zM28 25h1v1h-1zM0 26h1v1h-1zM2 26h3v1h-3zM6 26h1v1h-1zM10 26h3v1h-3zM15 26h2v1h-2zM20 26h1v1h-1zM23 26h2v1h-2zM26 26h3v1h-3zM0 27h1v1h-1zM6 27h1v1h-1zM9 27h2v1h-2zM15 27h1v1h-1zM18 27h1v1h-1zM22 27h5v1h-5zM28 27h1v1h-1zM0 28h7v1h-7zM8 28h1v1h-1zM10 28h1v1h-1zM14 28h3v1h-3zM18 28h4v1h-4zM23 28h2v1h-2z',
};

/** Where someone is reading: in the app, on an iPhone or iPad that can install it, on a computer beside one, or elsewhere. */
export type AppPlace = 'app' | 'iphone' | 'computer' | 'other';

export function appPlace(): AppPlace {
  const ua = navigator.userAgent;
  if (isNativeApp() || isNativeAppUserAgent(ua)) return 'app';
  if (/iPhone|iPad|iPod/.test(ua)) return 'iphone';
  // An iPad asks for the desktop site and says it is a Mac; no Mac has a touch screen.
  if (/Macintosh/.test(ua)) return navigator.maxTouchPoints > 1 ? 'iphone' : 'computer';
  return /Android|Mobile/.test(ua) ? 'other' : 'computer';
}

const never = () => () => {};

/** `appPlace()` for a render: 'other' on the server and while hydrating, so the two agree. */
export function useAppPlace(): AppPlace {
  return useSyncExternalStore(never, appPlace, () => 'other' as const);
}
