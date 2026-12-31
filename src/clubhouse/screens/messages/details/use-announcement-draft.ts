'use client';

import { useCallback, useState } from 'react';
import { useLocalDraft, type ChDraft } from '../../../lib/use-local-draft';
import { type AnnDraft, NO_ANN } from './phone-types';

const hasWords = (d: AnnDraft) => !!(d.title.trim() || d.body.trim());

/** What storage gave back, in the form's shape: an older or damaged draft fills what it can. */
function read(value: AnnDraft): AnnDraft {
  const v = (value ?? {}) as Partial<AnnDraft>;
  return {
    title: typeof v.title === 'string' ? v.title : '',
    body: typeof v.body === 'string' ? v.body : '',
    urgent: v.urgent === true,
    ack: v.ack !== false,
  };
}

/**
 * A coach's announcement not yet posted. Cancel, Esc and the backdrop keep it in the form (wave 5 #7); leaving Messages,
 * a reload or a closed tab keep it on this device (lib/use-local-draft.ts), one per person and team, and the next New
 * announcement offers it back. A post that lands, Start over, or clearing the words forgets it; a post that fails doesn't.
 * Only words make a draft: a switch alone is nothing to give back.
 */
export function useAnnouncementDraft(teamId: string | null | undefined) {
  const team = teamId ?? '';
  const { found, keep, clear, dismiss } = useLocalDraft<AnnDraft>('messages.announcement', team, !!teamId);
  // Held with its team, so another team's form opens empty.
  const [held, setHeld] = useState<{ team: string; draft: AnnDraft }>({ team, draft: NO_ANN });
  const draft = held.team === team ? held.draft : NO_ANN;

  const set = useCallback(
    (next: AnnDraft) => {
      setHeld({ team, draft: next });
      if (hasWords(next)) {
        // Typing while a draft is offered answers it: this announcement is the draft now.
        dismiss();
        keep(next);
      } else if (!found) clear();
    },
    [team, found, keep, clear, dismiss],
  );
  const kept = found && hasWords(read(found.value)) && !hasWords(draft) ? found : null;
  const offer: ChDraft<AnnDraft> | null = kept && { value: read(kept.value), savedAt: kept.savedAt };
  const use = useCallback(() => {
    if (!found) return;
    setHeld({ team, draft: read(found.value) });
    dismiss();
  }, [team, found, dismiss]);

  return { draft, set, offer, use, startOver: clear };
}

export type AnnouncementDraft = ReturnType<typeof useAnnouncementDraft>;
