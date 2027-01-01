'use client';

import { useEffect, useMemo, useState } from 'react';
import type { ChRoundsLibrary } from '../data/rounds-shape';
import type { LiveShare, LiveSnapshot } from '../live/model';
import type { LiveSharePorts } from '../live/share-ports';
import type { ChTeamRounds } from '../data/team-rounds-shape';
import { RoundsLibrary } from '../screens/rounds/RoundsLibrary';
import { TeamRounds, type TeamView } from '../screens/rounds/TeamRounds';
import type { ChReadRoundHoles } from '../screens/rounds/ExportRounds';
import type { ChRoundsWrites } from '../screens/rounds/writes';
import { previewReadRoundHoles } from './export-holes';

const wait = <T,>(v: T) => new Promise<T>((r) => setTimeout(() => r(v), 400));

/**
 * The round in progress's sharing, kept in memory (C4, preview capture 2c). Left to its default the library read
 * golf_round_live from the browser, and the preview has no session: the read failed ("Could not connect to the server")
 * and the console logged it. A signed-in player reads under their own session, and a failed read hides the control.
 */
export function previewSharePorts(start: LiveShare = 'coaches'): LiveSharePorts {
  let level = start;
  const saved = (share: LiveShare) => wait({ success: true as const, data: { share, seq: null, clamped: false } });
  return {
    loadPrefs: () => wait({ practiceShare: level }),
    setNext: (share) => saved((level = share)),
    loadRoundShare: () => wait(level),
    setShare: (_roundId, share) => saved((level = share)),
    setPrefs: (practiceShare) => wait({ success: true as const, data: { practiceShare: (level = practiceShare) } }),
  };
}

/** Export's read, failing: pressing Export answers CH-11080. */
const exportFailed: ChReadRoundHoles = () => wait({ success: false as const, error: 'Preview: this read is set to fail.' });

/**
 * The Rounds library with fake writes for the dev preview (`?state=failwrites` makes them fail, `export-failed` Export's read). Nothing
 * reaches the server. `refreshed` is what the page is handed second: a refresh that failed, over the library it already shows (stale).
 */
export function PreviewRounds({ data, refreshed, state }: { data: ChRoundsLibrary; refreshed?: ChRoundsLibrary; state?: string }) {
  const [shown, setShown] = useState(data);
  // The refresh that failed arrives after the page is on screen.
  useEffect(() => setShown(refreshed ?? data), [data, refreshed]);
  const fail = state === 'failwrites';
  const writes = useMemo<ChRoundsWrites>(() => ({ discard: () => wait(fail ? { success: false, error: 'Preview: this save is set to fail.' } : { success: true }) }), [fail]);
  const sharePorts = useMemo(() => previewSharePorts(), []);
  const readHoles = useMemo(() => (state === 'export-failed' ? exportFailed : previewReadRoundHoles(data.rounds.list)), [data.rounds.list, state]);
  return <RoundsLibrary data={shown} playerId="preview-player" writes={writes} sharePorts={sharePorts} readHoles={readHoles} />;
}

/**
 * Team rounds for the dev preview: Export's holes are made up from the listed rounds, so nothing reaches the server.
 * `live` is the round in progress (state=live) and `liveNow` the clock it reads at. `stale` draws the page good first and then
 * hands it a failed refresh, the way a coach sees "may be out of date" (CH-11219). `player` is the fixture player the page opens
 * picked (`?player=<id>`); `state` opens the Practice tab (practice, nopractice) and a search with no match (nomatch), and `view`
 * (`?view=practice | all`) opens any other state on that tab.
 */
export function PreviewTeamRounds({ data, live, liveNow, stale = false, player = null, state, view }: { data: ChTeamRounds; live?: LiveSnapshot; liveNow?: number; stale?: boolean; player?: string | null; state?: string; view?: string }) {
  const [shown, setShown] = useState(data);
  useEffect(() => {
    // The refresh that failed arrives after the page is on screen.
    if (stale) setShown({ ...data, rounds: { list: [], error: true } });
    else setShown(data);
  }, [data, stale]);
  const readHoles = useMemo(() => previewReadRoundHoles(data.rounds.list), [data.rounds.list]);
  // The tab and the search are the screen's own state; the preview's states open on them (practice, nomatch).
  const tab: TeamView | undefined = state === 'practice' || state === 'nopractice' || view === 'practice' ? 'practice' : view === 'all' ? 'all' : undefined;
  const initial = useMemo(() => ({ player, view: tab, q: state === 'nomatch' ? 'Brenden' : undefined }), [player, state, tab]);
  return <TeamRounds teamId="preview-team" data={shown} live={live} liveNow={liveNow} readHoles={readHoles} initial={initial} />;
}
