import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { ChClassDay } from '@/lib/golf/class-day-shape';
import { chLogServer } from '../lib/track-server';
import { readScheduleCoverage, readTeamClassDay, type ChScheduleCoverage } from './class-day-read';

/** What Coach Home's class line is first drawn from: the class day, who has added classes when no term covers it, and when it was read. */
export interface ChHomeClassLine {
  day: ChClassDay;
  coverage: ChScheduleCoverage | null;
  now: number;
}

/** How long Home waits for the class line once everything else on the page is in. */
export const CLASS_LINE_GRACE_MS = 150;

/**
 * HOME-C16: the class line's own read, started with the rest of Home. It used to be read in the browser once the page was up, and
 * its arrival pushed the whole board down. Null when there is nothing to read or the read failed (logged): Home leaves the line out.
 */
export async function loadHomeClassLine(supabase: unknown, teamId: string, today: Promise<string>): Promise<ChHomeClassLine | null> {
  try {
    const sb = supabase as SupabaseClient;
    const read = await readTeamClassDay(sb, teamId);
    if (read.kind === 'error') chLogServer('home', 'class line', read.error);
    if (read.kind !== 'ok') return null;
    const day = read.value;
    let coverage: ChScheduleCoverage | null = null;
    if (!day.term) {
      const res = await readScheduleCoverage(sb, teamId, day.players.map((p) => p.playerId), await today);
      if (res.kind === 'error') chLogServer('home', 'class schedules', res.error);
      if (res.kind === 'ok') {
        if (res.value.termsError) chLogServer('home', 'class terms', res.value.termsError);
        coverage = res.value.coverage;
      }
    }
    return { day, coverage, now: day.fetchedAt };
  } catch (error) {
    chLogServer('home', 'class line', error);
    return null;
  }
}

/** The line if it is in by now, or within the grace; otherwise null, so a slow class read never holds the page up. */
export async function classLineInTime(read: Promise<ChHomeClassLine | null>, graceMs: number = CLASS_LINE_GRACE_MS): Promise<ChHomeClassLine | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), graceMs);
  });
  try {
    return await Promise.race([read, late]);
  } finally {
    clearTimeout(timer);
  }
}
