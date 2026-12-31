'use client';

import { useState } from 'react';
import type { ChCorrections } from '../../data/coachhelm-engine-shape';
import { CorrectionChips, ReadLater } from './Corrections';
import type { ChReadAnswers } from './use-read-answers';

/** "Is this read right?" where a read is drawn on its own (its page, the file's pop-up): the answers, and when a held read comes back. */
export function ReadAnswer({ c, answers }: { c: ChCorrections; answers: ChReadAnswers }) {
  const now = answers.answered(c);
  const [held, setHeld] = useState<number | null>(now.laterRounds);
  return (
    <>
      {held != null && <ReadLater rounds={held} />}
      <CorrectionChips c={now} held={held} onHeld={setHeld} onAnswer={(a) => answers.keep(c.insightId, a)} />
    </>
  );
}
