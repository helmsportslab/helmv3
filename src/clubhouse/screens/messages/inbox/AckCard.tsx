'use client';

import { useState } from 'react';
import '../../../styles/messages-widgets.css';
import { Check, Megaphone } from 'lucide-react';
import type { ChMessagesApi } from '../api/types';
import { needsMyAck, type ChAnnouncement } from '../model';
import { BrassSeat } from '../../../ui/Brass';
import { Button } from '../../../ui/Button';
import { Swap } from '../../../ui/Swap';
import { chTrail } from '../../../lib/track';
import { plural } from '../../../lib/plural';
import { dayLabel } from '../model';

/** MSG-2: the announcements waiting on this player, newest first (the read's own order). Empty for a coach. */
export function waitingOnMe(api: Pick<ChMessagesApi, 'announcements' | 'viewer'>): ChAnnouncement[] {
  return api.announcements.filter((a) => needsMyAck(a, api.viewer.role));
}

/** The card's heading: what is waiting, and how many when more than one. */
export function ackCardTitle(n: number): string {
  return n > 1 ? `${n} need your acknowledgement` : 'Needs your acknowledgement';
}

/** "Nick Rini · Today · 2 files, 1 task": who posted it, when, and what comes with it. */
export function ackCardFrom(api: Pick<ChMessagesApi, 'signers' | 'now' | 'timeZone'>, a: ChAnnouncement): string {
  const extras = [a.docCount > 0 && plural(a.docCount, 'file'), a.taskCount > 0 && plural(a.taskCount, 'task')].filter(Boolean).join(', ');
  return [a.authorId ? api.signers?.[a.authorId]?.name : null, a.publishedAt ? dayLabel(a.publishedAt, api.now, api.timeZone) : null, extras].filter(Boolean).join(' · ');
}

/**
 * MSG-2 (owner pick A, 3 Dec 2026; the green card 1 Jan 2027): what is waiting on the player leads the inbox. The one green
 * card above the conversations, with the newest announcement still asking for an acknowledgement: its title, two
 * lines of it, Acknowledge and Open. Acknowledging it moves the card to the next one waiting; with none left the card is
 * gone: it fades where it stands and the conversations close up under it (ui/Swap), so the tap reads as done. A coach has nothing to acknowledge and never sees it. Hidden while a search asks, so the results come first.
 */
export function AckCard({ api, q = '' }: { api: ChMessagesApi; q?: string }) {
  const [busy, setBusy] = useState<string | null>(null);
  const waiting = waitingOnMe(api);
  const a = waiting[0];
  if (api.viewer.role === 'coach' || q.trim()) return null;
  const card = a && (
    <section className="ch-msw-lead ch-br-green ch-br-frame" data-on-green="" aria-label={ackCardTitle(waiting.length)} data-ch-ack-card="">
      <div className="ch-msw-lead__head">
        <BrassSeat icon={Megaphone} tone="foil" />
        <div>
          <p className="ch-msw-lead__k">{a.urgent ? `Urgent · ${ackCardTitle(waiting.length).replace('Needs', 'needs')}` : ackCardTitle(waiting.length)}</p>
          <h2 className="ch-msw-lead__t">{a.title}</h2>
        </div>
      </div>
      {a.body && <p className="ch-msw-lead__b">{a.body}</p>}
      <p className="ch-msw-lead__from ch-num">{ackCardFrom(api, a)}</p>
      <div className="ch-msw-lead__acts">
        <Button data-ctl="CTL-P007-154"
          variant="primary"
          className="ch-msw-onbrass"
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
          className="ch-msw-ongreen"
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
