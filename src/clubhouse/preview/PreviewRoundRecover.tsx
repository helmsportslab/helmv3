'use client';

import { useMemo } from 'react';
import type { HoleStats } from '@/lib/types/golf';
import { RoundRecover } from '../screens/rounds/recover/RoundRecover';
import type { ChRecoverPorts } from '../screens/rounds/recover/ports';
import { buildRecoverRounds, type ChDeviceCopy, type ChDeviceDraft } from '../screens/rounds/recover/scan';

const PLAYER = 'preview-player';
const MINUTE = 60_000;
const wait = <T,>(v: T) => new Promise<T>((r) => setTimeout(() => r(v), 400));
const REFUSED = { success: false as const, error: 'Preview: this save is set to fail.' };

function copy(id: string, courseName: string, scored: number, minutesAgo: number, rest: Partial<Omit<ChDeviceCopy, 'draftData'>> = {}): ChDeviceCopy {
  const draftData: ChDeviceDraft = {
    step: 'tracking',
    setupData: { courseName, courseCity: 'Raleigh', courseState: 'NC', courseRating: '', courseSlope: '', teesPlayed: 'Blue', roundType: 'practice', roundDate: '2026-10-24' },
    holes: Array.from({ length: 18 }, (_, i) => ({ number: i + 1, par: 4, yardage: 390, score: i < scored ? 4 : null })),
    completedHoleStats: Array.from({ length: scored }, (_, i) => ({ holeNumber: i + 1, par: 4, score: i % 4 === 3 ? 5 : 4 }) as HoleStats),
    currentHoleIndex: Math.min(scored, 17),
  };
  return { id, playerId: PLAYER, source: 'localstorage', timestamp: Date.now() - minutesAgo * MINUTE, draftData, ...rest };
}

/** The rounds a phone holds in each state. Made up: nothing is read from this device or sent anywhere. */
function copies(state: string | undefined): ChDeviceCopy[] {
  if (state === 'empty' || state === 'unreadable') return [];
  const first = copy('one', 'Pine Hollow Golf Club', 11, 18);
  if (state === 'one') return [first];
  if (state === 'long') return [copy('long', 'The Country Club at Old Pine Hollow Lakes, Championship Course', 17, 95), first];
  return [first, copy('two', 'Mill Creek', 18, 60 * 26, { source: 'modern-indexeddb', syncStatus: 'failed', syncError: 'That save did not go through.' }), copy('three', 'Carver Links', 4, 60 * 50)];
}

/** Recover a round over a made-up device scan (`?state=one | empty | long | unreadable | partial | failwrites`). */
export function PreviewRoundRecover({ state }: { state?: string }) {
  const ports = useMemo<ChRecoverPorts>(() => {
    const fail = state === 'failwrites';
    return {
      scan: () => wait({ rounds: buildRecoverRounds(copies(state), PLAYER), unreadable: state === 'unreadable', partial: state === 'partial' }),
      resume: () => wait(fail ? REFUSED : { success: true as const, data: { href: '/clubhouse-preview/track', done: 'Round restored' } }),
      retrySync: () => wait(fail ? REFUSED : { success: true as const, data: { synced: 1, declined: false } }),
      discard: () => wait(fail ? REFUSED : { success: true as const }),
    };
  }, [state]);
  return <RoundRecover playerId={PLAYER} ports={ports} />;
}
