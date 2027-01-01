'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, MessageSquare } from 'lucide-react';
import type { ChProposal } from '../../data/coachhelm-shape';
import { haptic } from '../../lib/haptics';
import { isOffline, normalise, useAction } from '../../lib/use-action';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { useToast } from '../../ui/Toast';
import { messageCoachHref } from '../home/player-links';
import { deliverAfterLeaving } from '../../lib/leave-write';
import type { ChPlayerWrites } from './writes';

/**
 * One focus area a coach proposed, answered by the player it is for (Q-77): Accept starts it, Decline sets it aside. The same two
 * actions and the same refusal behaviour as Stats Development's Accept and Decline, with this page's own catalog numbers. The
 * answer confirms itself in place (the chip), so Accept has no success toast; the follow-up is inside the action, so a toast's Retry
 * that lands shows the chip too. Nothing refreshes the page away from it (131501).
 *
 * Decline is held while its toast offers Undo (wave 7, decision C; the calendar's held move, P006-B3): the chip shows at once with
 * "Tell coach why", and the decline is written when Undo stops being offered (the toast's onExpire), or at once when the page is
 * left. There is no reverse of a decline to call, so Undo is the write never sent. A write that fails puts Accept and Decline back.
 */
export function ProposalRow({ p, writes, quiet = false }: { p: ChProposal; writes: ChPlayerWrites; quiet?: boolean }) {
  const [answered, setAnswered] = useState<'accepted' | 'declined' | null>(null);
  const accept = useAction(
    'coachhelm.acceptFocusArea',
    async () => {
      const res = await writes.accept(p.id);
      if (normalise(res).success) setAnswered('accepted');
      return res;
    },
    { done: '', failed: `Couldn’t accept ${p.title}`, hint: 'It is still waiting for you. Try again.', code: 'CH-13004' },
  );
  const decline = useAction(
    'coachhelm.declineFocusArea',
    async () => {
      const res = await writes.decline(p.id);
      if (normalise(res).success) setAnswered('declined');
      return res;
    },
    { done: '', failed: `Couldn’t decline ${p.title}`, hint: 'It is still waiting for you. Try again.', code: 'CH-13005' },
  );
  const toast = useToast();
  /** The decline waiting on its Undo; each is its own record, so a stale toast never acts on a newer one. */
  const held = useRef<{ write: () => void } | null>(null);
  const write = useRef<() => Promise<void>>(async () => {});
  write.current = async () => {
    held.current = null;
    const res = await decline.run();
    // Not written (offline, refused, thrown): the buttons come back beside the error toast, whose Retry sets the chip again.
    if (!res.success) setAnswered(null);
  };
  // Leaving the page writes a waiting decline at once, as the calendar's held move does.
  useEffect(() => {
    const flush = () => held.current?.write();
    const leave = () => {
      if (held.current) deliverAfterLeaving();
      flush();
    };
    window.addEventListener('pagehide', leave);
    return () => {
      window.removeEventListener('pagehide', leave);
      flush();
    };
  }, []);
  const holdDecline = () => {
    // Offline, nothing is held: the action says so itself (CH-1903) and nothing changes.
    if (isOffline()) {
      void decline.run();
      return;
    }
    haptic('select');
    setAnswered('declined');
    // Written early (the page was left), the toast goes with it: an Undo that could no longer undo is never left up.
    const notice = new AbortController();
    const entry = {
      write: () => {
        notice.abort();
        void write.current();
      },
    };
    held.current = entry;
    toast({
      title: `Declined · ${p.title}`,
      code: 'CH-13912',
      signal: notice.signal,
      action: {
        label: 'Undo',
        run: () => {
          if (held.current !== entry) return;
          held.current = null;
          setAnswered(null);
          haptic('select');
        },
      },
      onExpire: () => {
        if (held.current === entry) entry.write();
      },
    });
  };
  return (
    <li className="ch-hl-prop__r">
      <span className="ch-hl-prop__t">
        <b>{p.title}</b>
        <em>{p.from ? `From the read “${p.from}”` : 'Your coach proposed this as a focus.'}</em>
      </span>
      {answered ? (
        <span className="ch-hl-prop__a is-answered">
          <span className="ch-hl-done" role="status" data-ch-code="CH-13902">
            <Icon icon={Check} size={15} />
            <span>
              {answered === 'accepted' ? 'Started' : 'Declined'} · {p.title}
            </span>
          </span>
          {/* Optional: the reason goes to the coach who proposed it, in Messages (wave 7, decision C). Not offered when who that is
              didn't load: never a guess at the coach. */}
          {answered === 'declined' && p.coachUserId && (
            <Button data-ctl="CTL-P013-008" size="sm" variant="ghost" leftIcon={MessageSquare} href={messageCoachHref(p.coachUserId)}>
              Tell coach why
            </Button>
          )}
        </span>
      ) : (
        <span className="ch-hl-prop__a" role="group" aria-label={`Answer ${p.title}`}>
          <Button data-ctl="CTL-P013-009" size="sm" variant={quiet ? 'secondary' : 'primary'} busy={accept.pending} disabled={decline.pending} onClick={() => void accept.run()}>
            {accept.pending ? <span data-ch-code="CH-13404">Accepting…</span> : 'Accept'}
          </Button>
          <Button data-ctl="CTL-P013-010" size="sm" variant="ghost" busy={decline.pending} disabled={accept.pending} onClick={holdDecline}>
            {decline.pending ? <span data-ch-code="CH-13404">Declining…</span> : 'Decline'}
          </Button>
        </span>
      )}
    </li>
  );
}
