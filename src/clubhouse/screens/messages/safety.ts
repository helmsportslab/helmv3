'use client';

import { useCallback, useEffect, useState } from 'react';
import { getGolfMessageSafety } from '@/app/golf/actions/message-safety';
import { chReport } from '../../lib/track';

/**
 * Report and block in Messages (App Store Guideline 1.2), the screen's half. The viewer's blocks and reports are read
 * once when Messages opens; a message from someone the viewer blocked, or one they reported, is not drawn for them
 * (`hiddenForViewer`), in the Team Channel, groups and one-to-ones alike, whether it came with the first read or later
 * over realtime: the thread is derived from the hook's rows through this filter. Coach announcements are team
 * operations and are never hidden.
 *
 * Until the migration is applied the read answers `available: false`, and the screens offer no Report or Block.
 */

export type ChReportReason = 'harassment' | 'hate' | 'sexual' | 'violence' | 'spam' | 'other';

/** The report sheet's reasons, in order (the table's check constraint holds the same six). */
export const REPORT_REASONS: ReadonlyArray<{ value: ChReportReason; label: string; hint: string }> = [
  { value: 'harassment', label: 'Harassment or bullying', hint: 'Targeting, threatening or putting someone down' },
  { value: 'hate', label: 'Hate', hint: 'Attacks on who someone is' },
  { value: 'sexual', label: 'Sexual content', hint: 'Explicit or unwanted sexual messages' },
  { value: 'violence', label: 'Violence or self-harm', hint: 'Threats, or someone at risk' },
  { value: 'spam', label: 'Spam', hint: 'Scams, ads or repeated junk' },
  { value: 'other', label: 'Something else', hint: 'Tell us in the note' },
];

export const REPORT_NOTE_MAX = 500;

export interface ChSafetyState {
  available: boolean;
  blocked: ReadonlySet<string>;
  reported: ReadonlySet<string>;
}

const EMPTY: ChSafetyState = { available: false, blocked: new Set(), reported: new Set() };

/** A message the viewer should not see: someone else's, from a person they blocked, or one they reported. */
export function hiddenForViewer(m: { id: string; senderId: string; mine: boolean }, s: Pick<ChSafetyState, 'blocked' | 'reported'>): boolean {
  if (m.mine) return false;
  return s.blocked.has(m.senderId) || s.reported.has(m.id);
}

export function useMessageSafety(viewerUserId: string) {
  const [state, setState] = useState<ChSafetyState>(EMPTY);
  useEffect(() => {
    let live = true;
    getGolfMessageSafety()
      .then((r) => {
        if (live) setState({ available: r.available, blocked: new Set(r.blockedUserIds), reported: new Set(r.reportedMessageIds) });
      })
      .catch((err: unknown) => chReport(err, { surface: 'messages.safety', action: 'getGolfMessageSafety', severity: 'low' }));
    return () => {
      live = false;
    };
  }, [viewerUserId]);
  const setBlocked = useCallback((userId: string, on: boolean) => {
    setState((s) => {
      const blocked = new Set(s.blocked);
      if (on) blocked.add(userId);
      else blocked.delete(userId);
      return { ...s, blocked };
    });
  }, []);
  const addReported = useCallback((messageId: string) => {
    setState((s) => ({ ...s, reported: new Set(s.reported).add(messageId) }));
  }, []);
  return { state, setBlocked, addReported };
}
