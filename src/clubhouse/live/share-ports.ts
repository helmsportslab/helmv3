'use client';

import { createClient } from '@/lib/supabase/client';
import { setLiveShare, setLivePrefs, setNextLiveShare, type LivePrefsResult, type LiveShareResult } from '@/app/golf/actions/round-live';
import { getValidTimezone } from '@/lib/calendar/timezone';
import { liveTable } from '@/lib/golf/live-tables';
import { chReport } from '../lib/track';
import { dayInZone, isMissing, type LiveClient } from './live-queries';
import type { LiveRoundType, LiveShare } from './model';
import { floorShare } from './share';

/**
 * What the sharing controls need from the outside (the setup field, the in-round sheet, Settings): the player's practice
 * default, which also says whether the live table exists yet, and the three writes. One shape, so the controls are
 * tested with a stand-in and the screens hand in the browser's.
 */
export interface LiveSharePorts {
  /**
   * The practice default, or `null` when sharing is not there yet (the table is absent or the read failed): draw no
   * control. `pendingNext` is a setup choice the database still holds for the next round (one made in a setup that was
   * left without starting); round setup sends its own level at Start only when this differs from what it shows.
   */
  /** `null` while the live table doesn't exist; rejects when the read fails, so nobody reads a failure as "not there". */
  loadPrefs: () => Promise<LivePrefs | null>;
  /** Round setup: the level for the round about to be created. */
  setNext: (share: LiveShare, remember: boolean) => Promise<LiveShareResult>;
  /** The level a round in progress is at now, or `null` when sharing is not there yet. */
  loadRoundShare: (roundId: string, type: LiveRoundType) => Promise<LiveShare | null>;
  /** A round in progress. */
  setShare: (roundId: string, share: LiveShare, remember: boolean) => Promise<LiveShareResult>;
  /** Settings: the practice default. */
  setPrefs: (practiceShare: LiveShare) => Promise<LivePrefsResult>;
}

export interface LivePrefs {
  practiceShare: LiveShare;
  /** The setup choice held for the next round (`next_share`), or null when none is held. Absent means none. */
  pendingNext?: LiveShare | null;
}

const asShare = (value: unknown): LiveShare | null => (value === 'off' || value === 'coaches' || value === 'team' ? value : null);

/** The player's own preference row, through their own session (RLS shows only theirs). Null without the table; a failed read throws. */
export async function readPracticeShare(client: LiveClient): Promise<LivePrefs | null> {
  const { data, error } = await liveTable(client, 'golf_round_live_prefs').select('practice_share, next_share').limit(1).maybeSingle();
  if (error) {
    if (isMissing(error)) return null;
    throw error;
  }
  const row = data as { practice_share?: string; next_share?: string | null } | null;
  return { practiceShare: asShare(row?.practice_share) ?? 'off', pendingNext: asShare(row?.next_share) };
}

/** The round's own live row, or (before its first save has made one) the level it will start at. */
export async function readRoundShare(client: LiveClient, roundId: string, type: LiveRoundType): Promise<LiveShare | null> {
  const { data, error } = await liveTable(client, 'golf_round_live').select('share').eq('round_id', roundId).maybeSingle();
  if (error) {
    if (!isMissing(error)) chReport(error, { surface: 'live.roundShare', severity: 'low' });
    return null;
  }
  const row = (data as { share?: string } | null)?.share;
  if (row === 'off' || row === 'coaches' || row === 'team') return row;
  const prefs = await readPracticeShare(client);
  return prefs ? floorShare(type, prefs.practiceShare) : null;
}

/**
 * The level of an unfinished round the Rounds page lists, or null when it has none to show. The database makes a live row only
 * for a team round dated today or yesterday on the team's calendar (`golf_round_live_refresh`). An older round without a row is
 * seen by nobody, and every change to it is refused, so `readRoundShare`'s "the level it will start at" would be untrue for it.
 * Shot entry keeps `readRoundShare`.
 */
export async function readListedRoundShare(client: LiveClient, roundId: string, type: LiveRoundType, now: Date = new Date()): Promise<LiveShare | null> {
  const { data: round, error } = await client.from('golf_rounds').select('round_date, team_id').eq('id', roundId).maybeSingle();
  if (error) throw error;
  if (!round?.team_id) return null;
  // Eastern when the team's zone isn't stored or didn't load, as the database does.
  const settings = await client.from('golf_team_settings').select('timezone').eq('team_id', round.team_id).maybeSingle();
  if (settings.error) chReport(settings.error, { surface: 'live.roundShare', action: 'timezone', severity: 'low' });
  if (round.round_date >= dayInZone(now, getValidTimezone(settings.data?.timezone), 1)) return readRoundShare(client, roundId, type);
  const live = await liveTable(client, 'golf_round_live').select('share').eq('round_id', roundId).maybeSingle();
  if (live.error && !isMissing(live.error)) throw live.error;
  return asShare(live.data?.share);
}

export const browserSharePorts: LiveSharePorts = {
  loadPrefs: async () => {
    try {
      return await readPracticeShare(createClient() as LiveClient);
    } catch (error) {
      chReport(error, { surface: 'live.prefs', severity: 'low' });
      throw error;
    }
  },
  loadRoundShare: async (roundId, type) => {
    try {
      return await readRoundShare(createClient() as LiveClient, roundId, type);
    } catch (error) {
      chReport(error, { surface: 'live.roundShare', severity: 'low' });
      return null;
    }
  },
  setNext: (share, remember) => setNextLiveShare(share, remember),
  setShare: (roundId, share, remember) => setLiveShare(roundId, share, remember),
  setPrefs: (practiceShare) => setLivePrefs({ practiceShare }),
};

/** The Rounds page's ports: shot entry's, except that an old round nobody can see has no level (`readListedRoundShare`). */
export const roundsPageSharePorts: LiveSharePorts = {
  ...browserSharePorts,
  loadRoundShare: async (roundId, type) => {
    try {
      return await readListedRoundShare(createClient() as LiveClient, roundId, type);
    } catch (error) {
      chReport(error, { surface: 'live.roundShare', severity: 'low' });
      return null;
    }
  },
};
