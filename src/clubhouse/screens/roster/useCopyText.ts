'use client';

import { useCallback, useEffect, useState } from 'react';
import { haptic } from '../../lib/haptics';
import { chShareOrCopy, useCanShare } from '../../lib/native-share';
import { useToast } from '../../ui/Toast';

/** Copy the team code or invite link: the OS success tap and a toast (CH-3703), or how to do it by hand (CH-3006). */
export function useCopyText() {
  const toast = useToast();
  return useCallback(
    async (text: string, what: string) => {
      try {
        await navigator.clipboard.writeText(text);
        toast({ title: `${what} copied` });
      } catch {
        // Clipboard refused (permission, insecure context): a browser limit, told with how to copy by hand, not reported.
        haptic('error');
        toast({ tone: 'error', title: `Couldn’t copy the ${what.toLowerCase()}`, body: 'Select it and copy it by hand.', code: 'CH-3006' });
      }
    },
    [toast],
  );
}

/**
 * The team's invite link and how to send it (ROS-4, and Invite players): the link to `/golf/join/<code>`, whether the OS share
 * sheet is there, and `share()`, which opens it or, refused (anything but the person closing it), copies the link instead.
 * The origin and the share check are read in an effect, so render stays free of window and navigator and the server's HTML
 * matches the first client render (no link, Copy) on the page this draws on.
 */
export function useInviteShare(teamName: string, code: string | null) {
  const copy = useCopyText();
  const [origin, setOrigin] = useState<string | null>(null);
  const canShare = useCanShare();
  useEffect(() => setOrigin(window.location.origin), []);
  const link = code && origin ? `${origin}/golf/join/${encodeURIComponent(code)}` : null;
  const share = useCallback(async () => {
    if (!link) return;
    // Closing the share sheet is not a failure; any other refusal copies the link instead (lib/native-share.ts).
    await chShareOrCopy({ title: `Join ${teamName} on GolfHelm`, text: `Join ${teamName} on GolfHelm with code ${code}.`, url: link }, () => copy(link, 'Invite link'));
  }, [link, teamName, code, copy]);
  return { link, canShare, share };
}
