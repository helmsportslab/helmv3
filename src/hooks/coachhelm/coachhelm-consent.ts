'use client';

/**
 * The consent gate `useCoachHelmChat` asks before it sends anything (App Store 5.1.2(i)). The Clubhouse shell provides
 * it (`CoachHelmConsentProvider`: the sheet that names Anthropic, with Allow and Not now); with no provider (a preview,
 * a unit test) there is no gate in the browser, and the chat route's own check still refuses a person who has not
 * allowed it.
 */
import * as React from 'react';
import type { AiConsentStatus } from '@/lib/coachhelm/ai-consent';

export interface CoachHelmConsentGate {
  /** The person's choice as this tab knows it: granted, declined (Not now, or withdrawn), or never asked (null). */
  status: AiConsentStatus | null;
  /**
   * Who is asked: a coach or a player. Settings words the choice by it: a player's Not now covers their own questions,
   * uploads and recaps, not what their coach's CoachHelm reads. Absent outside the shell's provider (a fixture).
   */
  viewer?: 'coach' | 'player';
  /**
   * Resolves true when CoachHelm may send: at once if the person already allowed it, otherwise once they press Allow in
   * the sheet this opens. False when they choose Not now (or close the sheet). Never rejects.
   */
  ensure: () => Promise<boolean>;
  /** The server refused for want of permission: forget a grant this tab still holds, so the next send asks again. */
  forget: () => void;
  /** Open the sheet with nothing waiting on it (Settings › Privacy's Allow). */
  review: () => void;
  /** Withdraw a grant (Settings › Privacy). Resolves false when the choice could not be saved. */
  withdraw: () => Promise<boolean>;
}

export const CoachHelmConsentContext = React.createContext<CoachHelmConsentGate | null>(null);

/** The gate, or null outside the Clubhouse shell. */
export function useCoachHelmConsent(): CoachHelmConsentGate | null {
  return React.useContext(CoachHelmConsentContext);
}
