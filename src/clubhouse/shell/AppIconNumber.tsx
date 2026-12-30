'use client';

import { useEffect } from 'react';
import { useNotificationBadges } from '@/contexts/notification-badge-context';
import { getAppIconNumber } from '@/app/golf/actions/unified-notifications';
import { isNativeApp } from '@/lib/utils/capacitor';
import { clearDeliveredNotifications } from '@/lib/utils/push-registration';
import { chReport } from '../lib/track';

async function clearWhenAllRead(stopped: () => boolean): Promise<void> {
  const left = await getAppIconNumber();
  // Only a counted 0 clears it. The coach's own counts are one team's; this one is every team's.
  if (left === 0 && !stopped()) await clearDeliveredNotifications();
}

/**
 * The phone's app icon (messages-18). Each push brings the number; here the app takes it away once nothing is left to
 * read, when it opens, comes back to the front, or the last unread is read. While something is unread the number stays
 * as the last push set it: the installed app can clear the number and can't set another.
 */
export function AppIconNumber() {
  const { messages, notificationsUnread, calendarNotifications } = useNotificationBadges();
  const nothingLeft = messages + notificationsUnread + calendarNotifications === 0;

  useEffect(() => {
    if (!nothingLeft || !isNativeApp()) return;
    let stopped = false;
    const check = () => {
      if (document.visibilityState === 'hidden') return;
      clearWhenAllRead(() => stopped).catch((err: unknown) => chReport(err, { surface: 'shell.appIcon', action: 'clear', severity: 'low' }));
    };
    check();
    document.addEventListener('visibilitychange', check);
    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', check);
    };
  }, [nothingLeft]);

  return null;
}
