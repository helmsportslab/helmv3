'use client';

import { useRouter } from 'next/navigation';
import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { haptic } from '../lib/haptics';
import { Modal } from '../ui/Modal';
import { DiscardConfirm } from '../screens/rounds/entry/parts';
import { failureLine } from '../screens/rounds/entry/labels';
import { discardRoundInProgress } from './discard-round';

/**
 * The Resume bar's discard (owner, 2026-10-31: "let me discard it"): the scorecard's own question (CH-11515), then the
 * scorecard's own steps (discard-round.ts). On success the shell reads again, so the bar goes.
 *
 * Its own module, loaded by the dock through next/dynamic: the question is the scorecard's, and the scorecard's
 * stylesheet (rounds-track.css, about 65 KB) came with it into the dashboard layout's CSS, so every first load, Home's
 * included, waited on it before it painted (iPhone, 2 Dec 2026). The dock mounts this once the page has settled, or on
 * the first touch of its X, so it is ready before the question is asked.
 */
export function DiscardRoundModal({ roundId, playerId, label, open, onClose }: { roundId: string; playerId: string; /** The round as the Resume bar names it (resumeRoundLabel). */ label: string; open: boolean; onClose: () => void }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const close = () => {
    if (busy) return;
    setError(null);
    onClose();
  };
  return (
    <Modal open={open} onClose={close} title="Round in progress" icon={Trash2} width={480} code="CH-1824">
      <DiscardConfirm
        code="CH-11515"
        label="Discard the round in progress"
        title="Discard this round?"
        body={`${label}. This can’t be undone.`}
        error={error != null ? failureLine('Couldn’t discard the round.', error || null, 'It is still saved. Try again, or resume it instead.') : null}
        errorCode="CH-11009"
        busy={busy}
        onKeep={close}
        onDiscard={async () => {
          setBusy(true);
          setError(null);
          const result = await discardRoundInProgress(roundId, playerId);
          setBusy(false);
          if (!result.ok) {
            haptic('error');
            setError(result.error ?? '');
            // A refusal can mean the round already finished or went elsewhere: read the shell again so the bar follows.
            router.refresh();
            return;
          }
          // The confirm already played the warning (DiscardConfirm's danger key); the landing is silent, not a success.
          onClose();
          router.refresh();
        }}
      />
    </Modal>
  );
}
