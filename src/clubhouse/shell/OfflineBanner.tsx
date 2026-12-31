'use client';

import { AnimatePresence, m } from 'motion/react';
import { WifiOff } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useOfflineSyncStatus } from '@/stores/offline-sync-store';
import { Icon } from '../ui/Icon';
import { useToast } from '../ui/Toast';
import { chFade } from '../lib/motion';
import { useChMotionMode } from '../lib/reduced-motion';
import { formatClock } from '../lib/dates';
import { useChClockText } from '../lib/use-clock';
import { chTrail } from '../lib/track';
import { plural } from '../lib/plural';
import { usePhoneChromeState } from './phone-chrome';

/** The line under the headline when round scoring is waiting on this device (rounds, holes and shots in IndexedDB). */
export function pendingLine(total: number): string | null {
  if (!(total > 0)) return null;
  return `${plural(total, 'change')} saved on this device will sync when you reconnect.`;
}

/** What still works, said in full: to VoiceOver as the connection drops, and to anyone who taps the line. */
const WORDS = 'You can keep reading and keep scoring a round; other changes need a connection.';

/**
 * CH-1901: one short line in the top bar while the device is offline, "Offline · as of 2:41 PM", and the rest on a tap.
 * Saves are refused with CH-1903 instead of spinning; only round scoring keeps going (it is held on the device and
 * synced later), so the words say exactly that, and count what the offline queue holds. The line goes when the connection
 * comes back.
 *
 * It has its own room in the bar (shell.css .ch-offline): on a phone the bar's title moves up for it, on a desk it
 * stands before the bar's keys. It was a strip laid over the top of the page, where it covered the page's title
 * (every-page-39); in the page's flow it pushed the page down (motion audit 2026-12-03, L7). In the bar it does neither.
 * It fades, and only for a change after mount: a page that opens offline shows it at once. No haptic marks a network drop.
 *
 * The time is when the page on screen last came from the server: its arrival, or the last refresh. A page opened with no
 * signal was fetched at some earlier moment nobody noted, so it shows no time instead of a wrong one.
 *
 * What VoiceOver hears comes from one status line that is on the page from the start and is filled as the connection
 * drops: a live region mounted with its words already in it is often not read at all (MDN, ARIA live regions).
 */
export function OfflineBanner({ pathname, loaded }: {
  pathname?: string;
  /** What the server last sent the shell: a new one with every refresh. */
  loaded?: unknown;
}) {
  const [offline, setOffline] = useState(false);
  const [asOf, setAsOf] = useState<Date | null>(null);
  const mode = useChMotionMode();
  const toast = useToast();
  const clock = useChClockText();
  const pending = pendingLine(useOfflineSyncStatus().pendingCount.total);
  // An immersive screen (the shot screen) hides the top bar and says offline itself (the track's CH-11901).
  const { immersive } = usePhoneChromeState();
  useEffect(() => setAsOf(navigator.onLine === false ? null : new Date()), [pathname, loaded]);
  useEffect(() => {
    const sync = () => {
      const now = navigator.onLine === false;
      setOffline((was) => {
        // CH-1605: the line comes and goes. The haptic map has nothing on a network drop (motion audit 2026-12-03, B7).
        if (was !== now) chTrail(now ? 'went offline' : 'back online');
        return now;
      });
    };
    sync();
    window.addEventListener('online', sync);
    window.addEventListener('offline', sync);
    return () => {
      window.removeEventListener('online', sync);
      window.removeEventListener('offline', sync);
    };
  }, []);
  const shown = offline && !immersive;
  const rest = pending ? `${WORDS} ${pending}` : WORDS;
  return (
    <>
      <p className="ch-sr-only" role="status">
        {shown ? `You’re offline. ${rest}` : ''}
      </p>
      <div className="ch-offline-anchor">
        <AnimatePresence initial={false}>
          {shown && (
            <m.button
              type="button"
              className="ch-offline"
              data-ctl="CTL-P001-098"
              data-ch-code="CH-1901"
              onClick={() => toast({ tone: 'error', title: 'You’re offline', body: rest, code: 'CH-1901', reported: true, replace: 'offline' })}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1, transition: chFade(mode) }}
              exit={{ opacity: 0, transition: chFade(mode) }}
            >
              <Icon icon={WifiOff} size={12} />
              <span className="ch-offline__t ch-num">
                Offline{asOf && <span className="ch-offline__at"> · <span className="ch-offline__asof">as of </span>{clock(formatClock(asOf))}</span>}
              </span>
              {pending && <span className="ch-sr-only" data-ch-offline-pending=""> {pending}</span>}
            </m.button>
          )}
        </AnimatePresence>
      </div>
    </>
  );
}
