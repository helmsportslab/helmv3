'use client';

import { useEffect, useRef, useState } from 'react';
import type { ChPlayerFigures } from '../../data/palette-figures';
import { chReport } from '../../lib/track';

/** How long a player must stay the top hit before their figures are asked for, so typing a name asks once. */
export const FIGURES_WAIT_MS = 180;

/**
 * The top hit's figures, kept for as long as the search stays open on one team. Null until they are here (and when they
 * can't be): the card stands without them.
 */
export function usePlayerFigures(playerId: string | null, scope: string, load?: (playerId: string) => Promise<ChPlayerFigures | null>): ChPlayerFigures | null {
  const [have, setHave] = useState<Readonly<Record<string, ChPlayerFigures>>>({});
  const held = useRef(have);
  held.current = have;
  const key = playerId ? `${scope}:${playerId}` : null;
  useEffect(() => {
    if (!key || !playerId || !load || held.current[key]) return;
    let live = true;
    const t = window.setTimeout(() => {
      load(playerId).then(
        (f) => {
          if (live && f) setHave((h) => ({ ...h, [key]: f }));
        },
        (err: unknown) => chReport(err, { surface: 'shell.search', action: 'load player figures', severity: 'low' }),
      );
    }, FIGURES_WAIT_MS);
    return () => {
      live = false;
      window.clearTimeout(t);
    };
  }, [key, playerId, load]);
  return key ? (have[key] ?? null) : null;
}
