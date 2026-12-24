'use client';

import { createContext, useContext } from 'react';
import type { QuickChatWeek } from '@/lib/coachhelm/v3/chat/quick-chat-week';

/**
 * What the `?qc=` preview hands the panel in place of a signed-in read. The live panel has no seam, so it reads the server.
 */
export interface QcSeamValue {
  planOn?: boolean;
  /** The week a calendar draft is drawn in (`WeekDraft`, chat/parts/DraftVisual.tsx): under a seam the card never reads the server, so it is handed here. */
  week?: QuickChatWeek;
  /** The keyboard's height, drawn as a block under the sheet: the capture browser has no keyboard to raise. */
  keyboard?: number;
  /** Today's thread was there before this open: the "Earlier today" rule is drawn over it. */
  today?: boolean;
  /** The coach's first name, as the greeting says it: a signed-in read would give it from the session. */
  firstName?: string;
  /** The hour of the day the greeting is for, so a capture says the same words at any time. */
  hour?: number;
  /** Words already in the composer (a capture of typing, a long question). */
  text?: string;
  /** The phone is offline: the line above the composer, Send off. */
  offline?: boolean;
}

export const QcSeam = createContext<QcSeamValue | null>(null);
export const useQcSeam = (): QcSeamValue | null => useContext(QcSeam);
