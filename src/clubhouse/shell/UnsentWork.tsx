'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { waitingEntries } from '@/lib/golf/message-outbox';
import { hostSignOutQuestion, type SignOutAnswer, type Unsent } from '../lib/unsent-work';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { useToast } from '../ui/Toast';

const count = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n} ${many}`);
const named = ({ messages, scores, marks }: Unsent) =>
  [messages ? count(messages, 'message', 'messages') : '', scores ? count(scores, 'practice score', 'practice scores') : '', marks ? count(marks, 'practice mark', 'practice marks') : '']
    .filter(Boolean)
    .join(', ')
    .replace(/, ([^,]*)$/, ' and $1');

/**
 * What this person wrote and has not sent, looked after by the shell so it does not depend on the page they are on
 * (messages-15): a message written with no signal sends itself from any page once the signal is back (CH-7037), and a
 * sign-out that would lose something asks first (CH-7036). The rule is lib/unsent-work.ts.
 */
export function UnsentWork({ userId }: { userId: string }) {
  useSendWaiting(userId);
  return <SignOutQuestion userId={userId} />;
}

/** Sends when the shell mounts, when the signal returns and when the app comes back to the front, only if something waits. */
function useSendWaiting(userId: string) {
  useEffect(() => {
    let gone = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let step = 0;
    const send = async () => {
      clearTimeout(timer);
      if (navigator.onLine === false || !waitingEntries(userId).length) return;
      // Loaded only when something waits: the Messages hook is large and most visits have nothing to send.
      const { drainMessageOutbox, DRAIN_BACKOFF_MS } = await import('@/hooks/golf/use-golf-messages');
      if (gone) return;
      const outcome = await drainMessageOutbox(userId);
      if (outcome === 'done') step = 0;
      if (gone || outcome !== 'stalled') return;
      clearTimeout(timer);
      timer = setTimeout(run, DRAIN_BACKOFF_MS[Math.min(step, DRAIN_BACKOFF_MS.length - 1)]);
      step += 1;
    };
    // A chunk that would not load is the same as no signal: the next event tries again.
    const run = () => void send().catch(() => undefined);
    const back = () => {
      step = 0;
      run();
    };
    const shown = () => {
      if (document.visibilityState === 'visible') run();
    };
    run();
    window.addEventListener('online', back);
    document.addEventListener('visibilitychange', shown);
    return () => {
      gone = true;
      clearTimeout(timer);
      window.removeEventListener('online', back);
      document.removeEventListener('visibilitychange', shown);
    };
  }, [userId]);
}

function SignOutQuestion({ userId }: { userId: string }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  // Null until first asked, then kept while the dialog closes, so its words don't blank on the way out.
  const [left, setLeft] = useState<Unsent | null>(null);
  const answer = useRef<((a: SignOutAnswer) => void) | null>(null);

  const settle = useCallback((a: SignOutAnswer) => {
    setOpen(false);
    answer.current?.(a);
    answer.current = null;
  }, []);

  useEffect(() => {
    const unhost = hostSignOutQuestion({
      userId,
      sending: (waiting) => toast({ title: `Sending ${named(waiting)} first` }),
      ask: (next) =>
        new Promise((resolve) => {
          answer.current?.('stay');
          answer.current = resolve;
          setLeft(next);
          setOpen(true);
        }),
    });
    return () => {
      unhost();
      // The shell left with the question open: nobody chose to lose anything.
      answer.current?.('stay');
      answer.current = null;
    };
  }, [userId, toast]);

  if (!left) return null;
  const total = left.messages + left.scores + left.marks;
  const it = total === 1 ? 'it' : 'them';
  const later = left.waiting === total ? `Stay signed in and ${total === 1 ? 'it sends' : 'they send'} when you’re back online.` : 'Stay signed in to try again.';
  return (
    <Modal
      open={open}
      onClose={() => settle('stay')}
      role="alertdialog"
      code="CH-7036"
      title={`${named(left)} ${total === 1 ? 'hasn’t' : 'haven’t'} sent`}
      initialFocus="[data-ch-confirm-cancel]"
      footer={
        <>
          <Button data-ctl="CTL-P001-100" variant="secondary" onClick={() => settle('stay')} data={{ 'data-ch-confirm-cancel': '' }}>
            Stay signed in
          </Button>
          <Button data-ctl="CTL-P001-101" variant="danger" onClick={() => settle('leave')}>
            {`Sign out and lose ${it}`}
          </Button>
        </>
      }
    >
      <div className="ch-confirm__body">{`${later} Signing out now deletes ${it} from this device.`}</div>
    </Modal>
  );
}
