'use client';

import { useRouter } from 'next/navigation';
import { createContext, useContext, useEffect, type RefObject } from 'react';
import { useChPhone } from '../../../lib/use-phone';
import { useClubhouseRole } from '../../../shell/context';
import { PhoneTop } from '../../../shell/phone-chrome';
import type { ChPhoneBarParts } from '../../../ui/PhoneBar';
import { COACHHELM_HREF } from './SubTabs';

/** The switch frame's way back to the view Ask was opened from: it draws that view's skeleton at the tap (SwitchFrame). */
export const AskBackTo = createContext<(() => void) | null>(null);

/**
 * On the phone Ask has no Team and Ask switch over it: a back arrow at the bar's left leads to the CoachHelm page (owner, 22 Dec
 * 2026). The coach's page and the player's own board share one address.
 */
export function useAskBack(): NonNullable<ChPhoneBarParts['back']> {
  const router = useRouter();
  const player = useClubhouseRole() === 'player';
  const to = useContext(AskBackTo);
  return { ariaLabel: player ? 'Back to Board' : 'Back to Team', onBack: to ?? (() => router.push(COACHHELM_HREF.board)) };
}

/** The bar while Ask loads: the same arrow and title in the same places, so nothing changes at the left when the page lands. */
export function AskLoadingTop() {
  const phone = useChPhone();
  const back = useAskBack();
  return phone ? <PhoneTop back={back} title="CoachHelm" heading={false} /> : null;
}

/**
 * Ask fits itself above the app's keyboard, so its page never scrolls: only the thread does. iOS can still leave the page moved
 * after the keyboard comes or goes, with the box stranded near the top over blank paper (owner, 22 Dec 2026); this puts it back.
 * The two events are the app's own (@capacitor/keyboard); no browser sends them.
 */
export function useAskPageAtRest(root: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const rest = () => {
      const canvas = root.current?.closest<HTMLElement>('.ch-canvas');
      if (canvas?.scrollTop) canvas.scrollTop = 0;
      if (window.scrollY) window.scrollTo(0, 0);
    };
    window.addEventListener('keyboardDidShow', rest);
    window.addEventListener('keyboardDidHide', rest);
    return () => {
      window.removeEventListener('keyboardDidShow', rest);
      window.removeEventListener('keyboardDidHide', rest);
    };
  }, [root]);
}
