/**
 * APP-C04, first step: the phone remembers which round and hole were open.
 *
 * Opened with no signal, the iPhone app can't load any page of the site, so it shows the bundled public/offline.html.
 * That page runs on the app's own local address and can't see anything the site stored, so it told a player mid-round
 * only that they were offline, and went back to Home when signal returned. This hands the round's id, course and hole
 * to the app (`HelmOpenRoundPlugin`, ios/App/App/GolfBridgeViewController.swift), which the offline page reads.
 *
 * It never leaves the phone, holds no scores, and is dropped when the round is posted or left, at sign-out
 * (src/lib/offline/private-caches.ts), and by the app after a day. No capability gate: a build without the plugin
 * rejects the call, which is ignored, and its offline page stays as it was.
 */

import { Capacitor, registerPlugin } from '@capacitor/core';

export interface OpenRound {
  /** Null until the round has first been saved (one started with no signal). */
  roundId: string | null;
  course: string;
  /** The hole's number on the card, 1 to 18. */
  hole: number;
}

interface HelmOpenRoundBridge {
  remember(options: { roundId?: string; course: string; hole: number }): Promise<void>;
  forget(): Promise<void>;
}

const HelmOpenRound = registerPlugin<HelmOpenRoundBridge>('HelmOpenRound');

const inIosApp = () => Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios';

export function rememberOpenRound({ roundId, course, hole }: OpenRound): void {
  if (!inIosApp()) return;
  HelmOpenRound.remember({ ...(roundId ? { roundId } : {}), course, hole }).catch(() => undefined);
}

export async function forgetOpenRound(): Promise<void> {
  if (!inIosApp()) return;
  await HelmOpenRound.forget().catch(() => undefined);
}
