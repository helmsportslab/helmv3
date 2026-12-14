'use client';

import { useSyncExternalStore } from 'react';
import { isNativeAppUserAgent } from '@/lib/auth/session-idle-shared';
import { isNativeApp } from '@/lib/utils/capacitor';

const never = () => () => {};

/**
 * Whether the front door is drawn inside the App Store build, where it has no marketing home and no sign-up
 * (Guideline 3.1.1). Read on the first frame of a client navigation, so the links the app leaves out are never drawn and
 * then taken away; during hydration it reads false, as the server did, and SkyScript has already hidden those links
 * (`data-ch-web-only` under `html[data-ch-native]`, auth.css) so the render straight after removes nothing anyone saw.
 * It was a state set in an effect: on every app open the Home link and "New here?" were painted and then removed, and the
 * foot jumped.
 *
 * The shell's user-agent marker counts too (`HelmSportsLabsApp`, capacitor.config.ts appendUserAgent): it is what
 * SkyScript's pre-paint stamp reads, so React and that stamp agree, and the WebKit acceptance runs can open the app's
 * front door with the app's user agent alone.
 */
const inShell = () => isNativeApp() || isNativeAppUserAgent(navigator.userAgent);

export function useNativeShell(): boolean {
  return useSyncExternalStore(never, inShell, () => false);
}
