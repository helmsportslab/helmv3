'use client';

import { useState } from 'react';
import { Check, Megaphone, TriangleAlert } from 'lucide-react';
import type { ChMessagesApi } from '../api/types';
import { needsMyAck, type ChAnnouncement } from '../model';
import { Button } from '../../../ui/Button';
import { Icon } from '../../../ui/Icon';
import { Swap } from '../../../ui/Swap';
import { chTrail } from '../../../lib/track';

/** MSG-2: the announcements waiting on this player, newest first (the read's own order). Empty for a coach. */
export function waitingOnMe(api: Pick<ChMessagesApi, 'announcements' | 'viewer'>): ChAnnouncement[] {
  return api.announcements.filter((a) => needsMyAck(a, api.viewer.role));
}

/** The card's heading: what is waiting, and how many when more than one. */
export function ackCardTitle(n: number): string {
  return n > 1 ? `${n} need your acknowledgement` : 'Needs your acknowledgement';
}

/**
 * MSG-2 (owner pick A, 3 Dec 2026): what is waiting on the player leads the inbox. One champagne card (attention, not an
 * error) above the conversations, with the newest announcement still asking for an acknowledgement: its title, two
 * lines of it, Acknowledge and Open. Acknowledging it moves the card to the next one waiting; with none left the card is
 * gone: it fades where it stands and the conversations close up under it (ui/Swap), so the tap reads as done. A coach has nothing to acknowledge and never sees it. Hidden while a search asks, so the results come first.
 */
export function AckCard({ api, q = '' }: { api: ChMessagesApi; q?: string }) {
  const [busy, setBusy] = useState<string | null>(null);
  const waiting = waitingOnMe(api);
  const a = waiting[0];
  if (api.viewer.role === 'coach' || q.trim()) return null;
  const card = a && (
    <section className="ch-ms-ack" aria-label={ackCardTitle(waiting.length)} data-ch-ack-card="">
      <div className="ch-ms-ack__eyebrow">
        <Icon icon={a.urgent ? TriangleAlert : Megaphone} size={14} />
        {ackCardTitle(waiting.length)}
      </div>
      <h2 className="ch-ms-ack__title">{a.title}</h2>
      {a.body && <p className="ch-ms-ack__body">{a.body}</p>}
      <div className="ch-ms-ack__acts">
        <Button data-ctl="CTL-P007-154"
          variant="primary"
          size="sm"
          leftIcon={Check}
          busy={busy === a.id}
          onClick={async () => {
            if (busy) return;
            setBusy(a.id);
            chTrail('messages acknowledge from card');
            try {
              await api.acknowledge(a.id);
            } finally {
              setBusy(null);
            }
          }}
        >
          Acknowledge
        </Button>
        <Button data-ctl="CTL-P007-155"
          variant="ghost"
          size="sm"
          onClick={() => {
            chTrail('messages open announcement from card');
            api.selectAnn(a.id);
          }}
        >
          Open
        </Button>
      </div>
    </section>
  );
  return (
    <Swap swapKey={a?.id ?? 'none'} className="ch-ms-ackswap">
      {card}
    </Swap>
  );
}
