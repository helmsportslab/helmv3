'use client';

import { ChevronRight, NotebookPen, Plus } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { saveRoundCoachNote } from '@/app/golf/actions/round-coach-note';
import { Button } from '../../ui/Button';
import { InlineNotice } from '../../ui/Notices';
import { useChReducedMotion } from '../../lib/reduced-motion';
import { useRefresh } from '../../lib/use-refresh';
import { Icon } from '../../ui/Icon';
import { Textarea } from '../../ui/Input';
import { SwapFade } from './course-motion';
import { SaveFailed, usePopupSave } from './frame/SaveFailed';
import { PieceCard } from './PieceCard';
import { useCloseUp } from './use-close-up';

const NOTE_MAX = 2000;

/**
 * The coach's note on a round (P011 review; design/handoff/rounds-review.jsx "Coach notes"). The player reads it, and sees
 * nothing at all when there is none. A coach of the player's team reads it too and writes or edits it here: the store is the
 * round's review row (`golf_round_reviews.coach_notes`, the column the Fairway page writes through `annotateReview`), saved by
 * `saveRoundCoachNote`, which also tells the player their coach left feedback.
 */
export function CoachNote({ roundId, note, error, canWrite, playerFirst }: { roundId: string; note: string | null; error?: boolean; canWrite: boolean; playerFirst: string | null }) {
  const router = useRouter();
  const { refresh, refreshing } = useRefresh();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  // What was just saved, shown until the page's own read of the note lands (router.refresh), so the card never flashes the old text.
  const [saved, setSaved] = useState<string | null>(null);
  const shown = saved ?? note;
  const card = useRef<HTMLDivElement>(null);
  // The writer is taller than the note: what is below slides to make room for it and back.
  const { mark, play } = useCloseUp(card, useChReducedMotion());
  useLayoutEffect(play, [editing, play]);
  // The editor closes and the focus goes back to the key that opened it, not to the page.
  const stop = () => {
    mark();
    setEditing(false);
    requestAnimationFrame(() => {
      if (document.activeElement === document.body || !document.activeElement) card.current?.querySelector<HTMLElement>('[data-cn-start]')?.focus({ preventScroll: true });
    });
  };

  const save = usePopupSave(
    'rounds.review.coachNote',
    async (text: string) => {
      const res = await saveRoundCoachNote(roundId, text);
      if (res.success) {
        setSaved(res.data?.note ?? text.trim());
        stop();
        router.refresh();
      }
      return res;
    },
    () => ({
      done: playerFirst ? `Note saved. ${playerFirst} can read it` : 'Note saved',
      failed: 'Couldn’t save the note',
      hint: 'What you wrote is still here. Try again.',
      code: 'CH-11023',
      about: `round note ${roundId}`,
    }),
    { open: editing },
  );

  if (!canWrite && !shown && !error) return null;

  const start = () => {
    setDraft(shown ?? '');
    mark();
    setEditing(true);
  };
  const trimmed = draft.trim();

  return (
    <div className="ch-rv-cn" ref={card}>
      <PieceCard
        icon={NotebookPen}
        code="CH-11523"
        title={<span id="ch-rv-cn-h">{canWrite ? 'Coach note' : 'From your coach'}</span>}
        sub={error && !shown && !editing ? undefined : canWrite ? (playerFirst ? `${playerFirst} reads this on the round` : 'The player reads this on the round') : 'Left on this round'}
        action={
          !canWrite || editing || (error && !shown) ? undefined : shown ? (
            <button data-ctl="CTL-P011-012" data-cn-start="" type="button" className="ch-ch-textbtn" onClick={start}>
              Edit
              <Icon icon={ChevronRight} size={16} />
            </button>
          ) : (
            <Button data-ctl="CTL-P011-236" data={{ 'data-cn-start': '' }} size="sm" variant="secondary" className="ch-ch-key" leftIcon={Plus} onClick={start}>
              Add a note
            </Button>
          )
        }
      >
        <SwapFade swap={editing}>
          {editing ? (
            <form
              className="ch-rv-cn__form"
              onSubmit={(e) => {
                e.preventDefault();
                if (trimmed && !save.pending) void save.run(trimmed);
              }}
            >
              <label className="ch-field" htmlFor="ch-rv-cn-text">
                <span className="ch-sr-only">Note for {playerFirst ?? 'the player'}</span>
                <Textarea
                  kind="notes"
                  id="ch-rv-cn-text"
                  className="ch-textarea"
                  rows={4}
                  maxLength={NOTE_MAX}
                  value={draft}
                  placeholder="What went well, and the one thing to work on."
                  readOnly={save.pending}
                  // The coach pressed Add a note or Edit a moment ago: the field is where they are going.
                  // eslint-disable-next-line jsx-a11y/no-autofocus
                  autoFocus
                  onChange={(e) => setDraft(e.target.value)}
                />
              </label>
              <SaveFailed failure={save.failure} />
              <div className="ch-rv-cn__actions">
                <span className="ch-num ch-rv-cn__count" aria-live="polite">
                  {draft.length}/{NOTE_MAX}
                </span>
                <Button data-ctl="CTL-P011-013" variant="secondary" className="ch-ch-key" onClick={stop} disabled={save.pending}>
                  Cancel
                </Button>
                <Button data-ctl="CTL-P011-014" variant="primary" className="ch-ch-key" type="submit" busy={save.pending} disabled={!trimmed}>
                  {save.pending ? 'Saving…' : 'Save note'}
                </Button>
              </div>
            </form>
          ) : shown ? (
            <p className="ch-rv-cn__t">{shown}</p>
          ) : error ? (
            // Try again in place, not "Reload" (F-0061).
            <InlineNotice code="CH-11222" title="We couldn’t check for a coach note" onRetry={refresh} retrying={refreshing} />
          ) : (
            <p className="ch-rv-cn__none">No note on this round yet.</p>
          )}
        </SwapFade>
      </PieceCard>
    </div>
  );
}
