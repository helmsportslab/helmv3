'use client';

import { useMemo } from 'react';
import type { ChQDetailCore } from '../../data/qualifiers';
import { firstName } from '../../lib/names';
import { againstField, briefOf, roundSpreads } from './brief';
import type { ChQStatus } from './model';
import { QualifierStrip, RoundSpreads } from './QualifierWidgets';
import '../../styles/qualifier-widgets.css';

/** The qualifier page's own highlights, off the board it already holds: the same facts and words as the list's (brief.ts). */
export function DetailStrip({ data, status }: { data: ChQDetailCore; status: ChQStatus }) {
  const b = data.board;
  const coach = data.role === 'coach';
  const brief = useMemo(
    () => (b ? briefOf(b, { status, selectionState: data.selectionState, numRounds: data.numRounds, coach, viewerId: data.viewerPlayerId }) : null),
    [b, status, data.selectionState, data.numRounds, data.viewerPlayerId, coach],
  );
  const field = useMemo(() => (b && !coach ? againstField(roundSpreads(b, data.numRounds, { coach, playerId: data.viewerPlayerId })) : null), [b, coach, data.numRounds, data.viewerPlayerId]);
  if (!b || data.entriesError) return null;
  return <QualifierStrip field={field} item={{ ...data, status, submitted: b.submitted, owed: b.owed ?? null }} brief={brief} coach={coach} today={data.today ?? undefined} viewerId={data.viewerPlayerId} from="detail" />;
}

/** How each round played, with the viewer followed down the rows, or a coach's leader. */
export function DetailSpreads({ data }: { data: ChQDetailCore }) {
  const b = data.board;
  const coach = data.role === 'coach';
  const lead = coach ? (b?.rows[0] ?? null) : null;
  const playerId = coach ? lead?.playerId : data.viewerPlayerId;
  const spreads = useMemo(() => (b ? roundSpreads(b, data.numRounds, { coach, playerId }) : []), [b, data.numRounds, coach, playerId]);
  if (!spreads.length) return null;
  const mark = coach ? (lead ? firstName(lead.name) : null) : 'You';
  return <RoundSpreads spreads={spreads} coach={coach} markName={mark} />;
}
