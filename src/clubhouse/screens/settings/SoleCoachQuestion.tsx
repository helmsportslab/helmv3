'use client';

import { useEffect, useRef } from 'react';
import { soleCoachLine, soleCoachNote, type SoleCoachTeam } from '@/lib/golf/sole-coach';

/**
 * What the delete dialogs ask the only coach of a team, once the server has said so and nothing is removed yet
 * (CH-8512). It takes the focus, because the field and the button that had it are gone from the dialog.
 */
export function SoleCoachQuestion({ teams }: { teams: readonly SoleCoachTeam[] }) {
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => ref.current?.focus({ preventScroll: true }), []);
  return (
    <p ref={ref} tabIndex={-1} className="ch-set-sole">
      {soleCoachLine(teams)} {soleCoachNote(teams)}
    </p>
  );
}
