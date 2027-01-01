'use client';

import { useIsPresent } from 'motion/react';
import { Mail } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type MouseEvent, type RefObject } from 'react';
import { requestPasswordResetAction } from '@/app/golf/actions/auth';
import { logError } from '@/lib/error-logging';
import { haptic } from '../../lib/haptics';
import { useChReducedMotion } from '../../lib/reduced-motion';
import { BrassSeat } from '../../ui/Brass';
import { useHydrationGuard } from '../../lib/use-hydration-guard';
import { AuthKeyLabel } from './AuthKey';
import { AuthNotice } from './AuthNotice';
import { RESET_RESEND_SECONDS, RESET_UNEXPECTED_MESSAGE, normalizeResetEmail, resetEmailProblem } from './forgot-state';
import { useGlide, type Glider } from './use-glide';
import { Input } from '../../ui/Input';

const ERROR_ID = 'golf-forgot-error';

/** A plain click, which the panel answers in place; a modified one (a new tab) is left to the link's own href. */
export const isPlainClick = (e: MouseEvent) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;

export interface ResetWords {
  aria: string;
  title: string;
  sub: string;
  idle: string;
  working: string;
}

const RESET_WORDS: ResetWords = { aria: 'Reset your password', title: 'Reset password', sub: 'Enter your email and we’ll send you a link.', idle: 'Send reset link', working: 'Sending reset link…' };

interface ResetProblem {
  message: string;
  code: string;
  /** Validation is about the field (marked, shaken); a failure to send is not. */
  field: boolean;
}

/**
 * The reset form, drawn in the sign-in panel over the same course (owner, 2026-10-07; no board yet, so it is up for
 * owner review). What it does is today's page (`/golf/forgot-password`): the same `requestPasswordResetAction`, which
 * answers the same whether or not the address has an account, the same checks and the same words. Only the drawing,
 * the motion and the haptics are new. The links keep their real hrefs, so without JavaScript today's pages still serve.
 */
export function ResetForm({
  initialEmail,
  focusOnMount,
  stageRef,
  onSent,
  onBack,
  requestReset = requestPasswordResetAction,
  words = RESET_WORDS,
}: {
  initialEmail: string;
  /** Opened by the person (not first paint): focus goes to the field, as today's page does. */
  focusOnMount: boolean;
  stageRef?: RefObject<HTMLElement | null>;
  onSent: (email: string) => void;
  onBack: (email: string) => void;
  /** The server action by default; the preview and the tests hand in their own. */
  requestReset?: typeof requestPasswordResetAction;
  /** The same form under another heading: the reset link page asks for a new link with it when the one it was opened with is spent. */
  words?: ResetWords;
}) {
  const [email, setEmail] = useState(initialEmail);
  const [problem, setProblem] = useState<ResetProblem | null>(null);
  // Bumped on every refusal, so a repeated one still moves focus and shakes again.
  const [nonce, setNonce] = useState(0);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const emailRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const keyRowRef = useRef<HTMLDivElement>(null);
  const altRef = useRef<HTMLParagraphElement>(null);
  const reduced = useChReducedMotion();
  // Read-only until React has hydrated the box, so a fast typist's address is not reset (see use-hydration-guard).
  const guard = useHydrationGuard();
  const anchor = stageRef ?? formRef;
  // CH-15608: a refusal arriving or clearing moves the key and the way back; they glide there.
  const gliders = useMemo<Glider[]>(() => [{ ref: anchor }, { ref: keyRowRef, within: anchor }, { ref: altRef, within: anchor }], [anchor]);
  const glide = useGlide(reduced, gliders);
  const [changes, setChanges] = useState(0);

  // CH-15820: opened from sign in, the field takes focus (today's page autofocuses it). Focus follows presence, and the
  // carried address is taken whenever it changes, because a view that comes back mid-leave is the same copy re-entering.
  const present = useIsPresent();
  useEffect(() => {
    if (present && focusOnMount) emailRef.current?.focus({ preventScroll: true });
  }, [present, focusOnMount]);
  useEffect(() => {
    setEmail(initialEmail);
  }, [initialEmail]);
  useEffect(() => {
    if (nonce > 0) emailRef.current?.focus();
  }, [nonce]);
  useLayoutEffect(() => {
    if (changes > 0) glide.play();
  }, [changes, glide]);

  const refuse = (p: ResetProblem) => {
    glide.capture();
    // CH-15703 a refusal about the field, CH-15704 a failure to send.
    haptic(p.field ? 'warning' : 'error');
    setProblem(p);
    setNonce((n) => n + 1);
    setChanges((n) => n + 1);
  };

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (inFlight.current) return;
    const normalized = normalizeResetEmail(email);
    const invalid = resetEmailProblem(normalized);
    if (invalid) {
      refuse({ ...invalid, field: true });
      return;
    }
    inFlight.current = true;
    setBusy(true);
    // CH-15720: Send reset link is tapped, silently: the answer (CH-15721 success, or the refusal) is the one haptic.
    try {
      // Rate limited on the server, and the same answer whether or not the address has an account (no enumeration).
      const result = await requestReset(normalized);
      if (!result.success) {
        refuse({ message: result.error ?? RESET_UNEXPECTED_MESSAGE, code: 'CH-15020', field: false });
        inFlight.current = false;
        setBusy(false);
        return;
      }
      // CH-15721, CH-15921: asked for; the panel moves on to check your email (the form leaves with its in-flight key).
      haptic('success');
      onSent(normalized);
    } catch (err) {
      logError(err instanceof Error ? err : new Error(String(err)), { component: 'ClubhouseResetForm', action: 'requestPasswordResetAction', sport: 'golf' });
      refuse({ message: RESET_UNEXPECTED_MESSAGE, code: 'CH-15021', field: false });
      inFlight.current = false;
      setBusy(false);
    }
  }

  const back = (e: MouseEvent<HTMLAnchorElement>) => {
    if (!isPlainClick(e)) return;
    e.preventDefault();
    onBack(normalizeResetEmail(email));
  };

  // CH-15609: a refusal about the field shakes it, as on sign in.
  const shake = nonce > 0 && problem?.field ? (nonce % 2 ? 'a' : 'b') : undefined;
  const invalid = !!problem?.field;

  return (
    <form ref={formRef} className="ch-au-form" onSubmit={handleSubmit} noValidate aria-label={words.aria}>
      <h1>{words.title}</h1>
      <p className="ch-au-sub">{words.sub}</p>
      <div className="ch-au-fields" data-invalid={invalid ? '' : undefined} data-shake={shake} data-ch-code={shake ? 'CH-15609' : undefined}>
        <div className="ch-au-field">
          <label className="ch-au-label" htmlFor="golf-forgot-email">
            Email
          </label>
          <div className="ch-au-input" data-seat="" data-invalid={invalid ? 'true' : undefined}>
            <BrassSeat icon={Mail} size={28} />
            <Input
              kind="email"
              ref={emailRef}
              id="golf-forgot-email"
              {...guard}
              autoComplete="username"
              enterKeyHint="send"
              required
              aria-required="true"
              aria-invalid={invalid || undefined}
              aria-describedby={problem ? ERROR_ID : undefined}
              placeholder="you@school.edu"
              value={email}
              // CH-15910: with the keyboard up, bring Send into view above it, as sign in does.
              onFocus={() => window.setTimeout(() => keyRowRef.current?.scrollIntoView({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' }), 320)}
              onChange={(e) => {
                setEmail(e.target.value);
                // Today's page: editing the address clears the refusal. What it held up glides back (CH-15608).
                if (problem) {
                  glide.capture();
                  setProblem(null);
                  setChanges((n) => n + 1);
                }
              }}
            />
          </div>
        </div>
      </div>
      {problem && (
        <div className="ch-au-err" key={nonce}>
          <AuthNotice tone="danger" id={ERROR_ID} code={problem.code}>
            {problem.message}
          </AuthNotice>
        </div>
      )}
      <div className="ch-au-submit" ref={keyRowRef}>
        {/* Stays on when the field is empty: Send says what is missing (today's page). CH-15420: in flight. */}
        <button data-ctl="CTL-P015-006" type="submit" className="ch-btn ch-btn--primary ch-btn--lg" disabled={busy} aria-busy={busy || undefined} data-ch-code={busy ? 'CH-15420' : undefined}>
          <AuthKeyLabel busy={busy} idle={words.idle} working={words.working} />
        </button>
      </div>
      <p className="ch-au-alt" ref={altRef}>
        Remember it?{' '}
        {/* CH-15922: back to sign in in place; the href is sign in for a new tab or no JavaScript. */}
        <Link data-ctl="CTL-P015-007" href="/golf/login" onClick={back} data-ch-code="CH-15922">
          Sign in
        </Link>
      </p>
    </form>
  );
}

/** Seconds left before another link can be asked for, and the way to start the wait again. */
function useResendWait() {
  const [left, setLeft] = useState(RESET_RESEND_SECONDS);
  const waiting = left > 0;
  useEffect(() => {
    if (!waiting) return;
    const tick = window.setInterval(() => setLeft((n) => Math.max(0, n - 1)), 1000);
    return () => window.clearInterval(tick);
  }, [waiting]);
  return { left, restart: () => setLeft(RESET_RESEND_SECONDS) };
}

/**
 * Nothing came (CH-15923): what to look at, then another link once the wait is over. The wait and every word are the same
 * for any address, because the server never says whether one has an account.
 */
function SendAgain({ email, requestReset }: { email: string; requestReset: typeof requestPasswordResetAction }) {
  const { left, restart } = useResendWait();
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ tone: 'info' | 'danger'; message: string; code: string } | null>(null);
  const send = async () => {
    if (busy || left > 0) return;
    setBusy(true);
    setSaid(null);
    try {
      const result = await requestReset(email);
      haptic(result.success ? 'success' : 'error');
      setSaid(result.success ? { tone: 'info', message: 'We asked for another link. Use the newest email.', code: 'CH-15923' } : { tone: 'danger', message: result.error ?? RESET_UNEXPECTED_MESSAGE, code: 'CH-15020' });
      if (result.success) restart();
    } catch (err) {
      logError(err instanceof Error ? err : new Error(String(err)), { component: 'ClubhouseResetSent', action: 'requestPasswordResetAction', sport: 'golf' });
      haptic('error');
      setSaid({ tone: 'danger', message: RESET_UNEXPECTED_MESSAGE, code: 'CH-15021' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <p className="ch-au-alt" data-ch-code="CH-15923">
        Nothing after a few minutes? Check spam, then{' '}
        {left > 0 ? (
          <span className="ch-au-wait ch-num">send it again in {left}s</span>
        ) : (
          <button data-ctl="CTL-P015-105" type="button" className="ch-au-linkbtn" disabled={busy} aria-busy={busy || undefined} onClick={() => void send()}>
            {busy ? 'sending…' : 'send it again'}
          </button>
        )}
      </p>
      {said && (
        <div className="ch-au-err">
          <AuthNotice tone={said.tone} code={said.code}>
            {said.message}
          </AuthNotice>
        </div>
      )}
    </>
  );
}

/**
 * Check your email (CH-15921): the address as it was asked for, and a way to fix it. It never says a link was sent: the
 * server does not say whether an address has an account, and these words are the same for every one.
 */
export function ResetSent({
  email,
  focusOnMount,
  onBack,
  onFix,
  requestReset = requestPasswordResetAction,
}: {
  email: string;
  focusOnMount: boolean;
  onBack: () => void;
  /** Back to the form with this address in it, to correct it. */
  onFix: () => void;
  /** The same call the form made; the preview and the tests hand in their own. */
  requestReset?: typeof requestPasswordResetAction;
}) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  const present = useIsPresent();
  // CH-15820: the heading takes focus, so the change is read out.
  useEffect(() => {
    if (present && focusOnMount) titleRef.current?.focus({ preventScroll: true });
  }, [present, focusOnMount]);
  return (
    <div className="ch-au-form ch-au-sent" data-ch-code="CH-15921">
      <h1 ref={titleRef} tabIndex={-1}>
        Check your email
      </h1>
      <p className="ch-au-sub">
        <b>{email}</b>
      </p>
      <p className="ch-au-body">
        If this address has an account, a link is on its way. Wrong address?{' '}
        <button data-ctl="CTL-P015-107" type="button" className="ch-au-linkbtn" onClick={onFix}>
          Change it
        </button>
      </p>
      <p className="ch-au-body">Open the link in the email to choose a new password. It expires in 1 hour.</p>
      <div className="ch-au-submit">
        <Link data-ctl="CTL-P015-008"
          href="/golf/login"
          className="ch-btn ch-btn--primary ch-btn--lg"
          data-ch-code="CH-15922"
          onClick={(e) => {
            if (!isPlainClick(e)) return;
            e.preventDefault();
            onBack();
          }}
        >
          Back to sign in
        </Link>
      </div>
      <SendAgain email={email} requestReset={requestReset} />
    </div>
  );
}
