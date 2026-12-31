'use client';

import { useClubhouseRole } from '../../shell/context';
import { ButtonWords } from './SkeletonWords';

/**
 * The qualifier head's three coach actions in waiting, each as wide as its words, so a coach's head is as tall loading
 * as loaded. A player's head has no actions, so nothing is held. `phone`: the phone qualifier's one (Manage selections
 * across the row; Edit is in the bar's sheet).
 */
export function SkeletonCoachActions({ phone = false }: { phone?: boolean }) {
  if (useClubhouseRole() === 'player') return null;
  if (phone) {
    return (
      <div className="ch-qfm-acts" aria-hidden="true">
        <ButtonWords>Manage selections</ButtonWords>
      </div>
    );
  }
  return (
    <div className="ch-qf-head__act" aria-hidden="true">
      <ButtonWords>Manage selections 00</ButtonWords>
      <ButtonWords>Edit qualifier 00</ButtonWords>
      <ButtonWords>Close qualifier 00</ButtonWords>
    </div>
  );
}
