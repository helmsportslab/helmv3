'use client';

import { useSyncExternalStore } from 'react';
import { chInApp } from './in-app-share';

export { ChInAppShareUnavailable, chInApp, chShareFile, type ChInAppShared } from './in-app-share';

/* The plain functions live in in-app-share.ts so server modules can import them; this file adds the render hook. */

const never = () => () => {};

/** `chInApp()` for a render: false on the server and while hydrating, so the server's HTML and the first render agree. */
export function useChInApp(): boolean {
  return useSyncExternalStore(never, chInApp, () => false);
}
