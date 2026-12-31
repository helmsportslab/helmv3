'use client';

import { createContext, useContext, type ReactNode } from 'react';
import { useLastGood } from '../../lib/use-last-good';
import { ListPresence, PresenceRow } from '../../ui/ListPresence';
import { RefreshNotice } from '../../ui/RefreshNotice';

const Stale = createContext(false);

/**
 * Keeps a Tournaments page on screen when a re-read of it fails: following a round re-reads every 30 seconds and every
 * save re-reads the page, and one missed answer used to swap the page, with any open sheet or typed score, for the failed
 * page. `id` names what is shown, so another event or round that fails is still the error. The head says the page may be
 * out of date, with the retry.
 */
export function KeepGood({ id, failed, children }: { id: string; failed: boolean; children: ReactNode }) {
  const { value, stale } = useLastGood(id, children, () => !failed);
  return <Stale.Provider value={stale}>{value}</Stale.Provider>;
}

/** True while the page on screen is what loaded before a re-read that failed. */
export const useStalePage = () => useContext(Stale);

/** Under the page's head while the last re-read failed (CH-16298). It comes unasked, so it fades in and out. */
export function StaleNotice() {
  const stale = useStalePage();
  return (
    <ListPresence>
      {stale && (
        <PresenceRow as="div" key="stale">
          <RefreshNotice code="CH-16298" title="This page may be out of date" body="We couldn’t refresh it just now. This is what loaded last time." />
        </PresenceRow>
      )}
    </ListPresence>
  );
}
