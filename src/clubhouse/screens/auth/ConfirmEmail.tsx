'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { haptic } from '../../lib/haptics';
import { chReport } from '../../lib/track';
import { confirmEmailResult, type ConfirmEmailResult } from './confirm-email-state';
import { GateFrame, useGateView } from './GateFrame';
import { GateChecking, GateKey } from './gate-fields';

export type ConfirmEmailStage = 'checking' | ConfirmEmailResult;

const WORDS: Record<ConfirmEmailResult, { title: string; lines: string[]; code: string }> = {
  done: {
    title: 'Your new email is set',
    lines: ['Sign in with it from now on. Your old email no longer works.'],
    code: 'CH-15980',
  },
  other: {
    title: 'One more link to open',
    lines: ['This address is confirmed. We sent a link to your other address too. Open that one to finish the change.', 'Until then, sign in with your old email.'],
    code: 'CH-15981',
  },
  expired: {
    title: 'This link has expired',
    lines: ['It was already used, or it is more than an hour old.', 'Try your new email first. If it doesn’t work, sign in with your old one and send a new link from Settings.'],
    code: 'CH-15982',
  },
};

/** Whether this browser is signed in. Reading it also lets the client finish the link here, where the change began. */
async function readSignedIn(): Promise<boolean> {
  try {
    const { data } = await createClient().auth.getSession();
    return !!data.session;
  } catch (err) {
    chReport(err, { surface: 'auth.confirmEmail', action: 'readSignedIn', severity: 'low' });
    return false;
  }
}

/**
 * /golf/confirm-email in Clubhouse: where the link in the "Confirm your new email" message lands, on any device. The
 * link used to come back through the sign-in callback, which can only finish in the browser that asked for the change:
 * on another phone the change was made and the person was shown a plain sign-in page, as if it had failed (settings-13).
 */
export function ConfirmEmail({
  signedIn = readSignedIn,
  initial,
  navigate,
}: {
  signedIn?: () => Promise<boolean>;
  /** The preview draws a chosen state without a round trip. */
  initial?: { stage: ConfirmEmailStage; here?: boolean };
  navigate?: (href: string) => void;
} = {}) {
  const router = useRouter();
  const { view, dir, moved, go, stageRef } = useGateView<ConfirmEmailStage>(initial?.stage ?? 'checking');
  const [here, setHere] = useState(initial?.here ?? false);
  const started = useRef(false);

  useEffect(() => {
    if (initial || started.current) return;
    started.current = true;
    // Read before the client starts: it takes `code` out of the address itself.
    const result = confirmEmailResult(window.location.search, window.location.hash);
    void signedIn().then((yes) => {
      setHere(yes);
      haptic(result === 'expired' ? 'warning' : 'success');
      go(result);
      window.history.replaceState(null, '', window.location.pathname);
    });
    // Once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const to = (href: string) => (navigate ? navigate(href) : router.push(href));

  return (
    <GateFrame label="Your new email" say={{ title: 'Same account, new address.', line: 'Your rounds and your team stay put' }} back={{ href: '/golf/login', label: 'Sign in' }} viewKey={view} dir={dir} stageRef={stageRef}>
      {view === 'checking' ? (
        <GateChecking title="Your new email" line="Checking your link…" rows={0} code="CH-15437" />
      ) : (
        <Result result={view} here={here} focusOnMount={moved} onGo={() => to(here ? '/golf/dashboard' : '/golf/login')} />
      )}
    </GateFrame>
  );
}

function Result({ result, here, focusOnMount, onGo }: { result: ConfirmEmailResult; here: boolean; focusOnMount: boolean; onGo: () => void }) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (focusOnMount) titleRef.current?.focus({ preventScroll: true });
  }, [focusOnMount]);
  const words = WORDS[result];
  return (
    <div className="ch-au-form ch-au-sent" role="status" data-ch-code={words.code}>
      <h1 ref={titleRef} tabIndex={-1}>
        {words.title}
      </h1>
      {words.lines.map((line, i) => (
        <p key={line} className={i === 0 ? 'ch-au-sub' : 'ch-au-body'}>
          {line}
        </p>
      ))}
      <GateKey data-ctl="CTL-P015-099"
        idle={here ? 'Continue to GolfHelm' : 'Sign in'}
        working="Opening…"
        busy={busy}
        type="button"
        onClick={() => {
          setBusy(true);
          onGo();
        }}
      />
    </div>
  );
}
