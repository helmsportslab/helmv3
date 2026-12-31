'use client';

import { formatClock } from '../../../lib/dates';
import { useChClock } from '../../../lib/use-clock';
import { DraftOffer } from '../../../ui/DraftOffer';
import type { AnnouncementDraft } from './use-announcement-draft';

/** The announcement this device kept, at the top of New announcement, on the desktop and the phone. */
export function AnnouncementDraftOffer({ draft }: { draft: AnnouncementDraft }) {
  const clock = useChClock();
  if (!draft.offer) return null;
  const { value, savedAt } = draft.offer;
  return (
    <DraftOffer
      title="Pick up your draft?"
      body={`${value.title.trim() || 'An announcement with no title yet'}. Kept on this device at ${formatClock(savedAt, undefined, clock)}; nothing has been posted.`}
      useLabel="Use draft"
      onUse={draft.use}
      onFresh={draft.startOver}
    />
  );
}
