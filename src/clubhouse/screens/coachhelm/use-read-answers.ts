'use client';

import { useCallback, useState } from 'react';
import { SNOOZE_CHECKPOINTS } from '@/lib/coachhelm/v3/corrections/types';
import type { ChCorrectionAnswer, ChCorrections } from '../../data/coachhelm-engine-shape';

/**
 * The answers given in this visit, by read. Saving one does not read the page again and the chips keep theirs only while drawn, so a
 * pop-up closed and opened again asked "Is this read right?" of someone who had just said.
 */
export function useReadAnswers() {
  const [said, setSaid] = useState<Record<string, ChCorrectionAnswer>>({});
  const keep = useCallback((insightId: string, answer: ChCorrectionAnswer) => setSaid((m) => ({ ...m, [insightId]: answer })), []);
  const answered = useCallback(
    (c: ChCorrections): ChCorrections => {
      const latest = said[c.insightId];
      return latest ? { ...c, latest, laterRounds: latest.kind === 'snooze' ? SNOOZE_CHECKPOINTS : null } : c;
    },
    [said],
  );
  return { answered, keep };
}

export type ChReadAnswers = ReturnType<typeof useReadAnswers>;
