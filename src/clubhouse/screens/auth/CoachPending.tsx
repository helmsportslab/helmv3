'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, useTransition } from 'react';
import { haptic } from '../../lib/haptics';
import { chEndSession, chSignOut } from '../../lib/sign-out';
import { chReport } from '../../lib/track';
import { Check, ClipboardList } from 'lucide-react';
import { Icon } from '../../ui/Icon';
import { AuthNotice } from './AuthNotice';
import { GateFrame, useGateView } from './GateFrame';
import { GateKey } from './gate-fields';
import { Pass } from './Pass';
import { useLastHereLabel } from './use-hour';

/** How often a waiting page looks again while it is in front of someone, and the least it waits between two looks. */
export const PENDING_RECHECK_MS = 60_000;
export const PENDING_MIN_GAP_MS = 15_000;

/** A player who came in as a coach: their session ends first, because the sign-up page sends anyone signed in back here. */
async function toSignUp() {
  await chEndSession('auth.pending', { keepUnsent: true });
  window.location.replace('/golf/signup');
}

/**
 * /golf/coach/pending in Clubhouse: where an assistant coach waits for the head coach to approve them. Today's page
 * (`src/app/golf/(onboarding)/coach/pending/page.tsx`), whose server read decides everything (signed out goes to sign
 * in; approved goes to the dashboard) and which this only draws. Looking again is that same read, run again:
 * `router.refresh()`, which redirects the moment the approval is there. It looks again by itself once a minute while the
 * page is in front of the person and when they come back to the tab, so they are not asked to reload.
 *
 * Sign out really signs out (the current page's link only goes to sign in, which leaves the session in place).
 *
 * `failed`: the page's read of the coach or of their approval failed (CH-15292). It says it couldn't check, with Try
 * again (the same read), and never the waiting copy: a coach who has been approved is not told to wait, and nobody is
 * told a request was sent that could not be read. It still looks again by itself, as the waiting page does.
 */
export function CoachPending({ programName, since = null, failed = false, signOut = chSignOut, signUp = toSignUp, refresh, initial }: { programName: string | null; /** When their coach account was made; null when it isn't known. */ since?: string | null; failed?: boolean; signOut?: () => Promise<boolean | void>; signUp?: () => Promise<void>; refresh?: () => void; initial?: { checked?: boolean; signOutFailed?: boolean } }) {
  const router = useRouter();
  const { view, dir, stageRef } = useGateView('waiting');
  const [pending, start] = useTransition();
  const [checkedAt, setCheckedAt] = useState<number | null>(initial?.checked ? Date.now() : null);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutFailed, setSignOutFailed] = useState(!!initial?.signOutFailed);
  const wasPending = useRef(false);
  const lastAt = useRef(0);

  const look = useCallback(() => {
    lastAt.current = Date.now();
    start(() => (refresh ? refresh() : router.refresh()));
  }, [refresh, router]);

  // The look has come back and the page is still here: they are still waiting.
  useEffect(() => {
    if (wasPending.current && !pending) setCheckedAt(Date.now());
    wasPending.current = pending;
  }, [pending]);

  useEffect(() => {
    const due = () => document.visibilityState === 'visible' && Date.now() - lastAt.current >= PENDING_MIN_GAP_MS;
    const tick = window.setInterval(() => due() && look(), PENDING_RECHECK_MS);
    const back = () => due() && look();
    document.addEventListener('visibilitychange', back);
    return () => {
      window.clearInterval(tick);
      document.removeEventListener('visibilitychange', back);
    };
  }, [look]);

  async function out(how: () => Promise<boolean | void> = signOut) {
    if (signingOut) return;
    setSigningOut(true);
    setSignOutFailed(false);
    haptic('press');
    try {
      await how();
    } catch (err) {
      chReport(err, { surface: 'auth.pending', action: 'signOut', severity: 'medium' });
      haptic('error');
      setSignOutFailed(true);
      setSigningOut(false);
    }
  }

  const madeOn = useLastHereLabel(since);
  return (
    <GateFrame
      label={failed ? 'We couldn’t check your approval' : 'Waiting for approval'}
      say={failed ? { title: 'GolfHelm for college golf.', line: 'Rounds, stats, travel and qualifiers in one place' } : { title: 'Almost on the team.', line: 'Your head coach has your request' }}
      back={null}
      tall={!failed}
      foot={
        // Web only: sign-up never happens in the app (owner, 2026-12-14), and the proxy sends the app's /golf/signup to sign in.
        <span data-ch-web-only="">
          Expected to be a player?{' '}
          <Link
            data-ctl="CTL-P015-001"
            href="/golf/signup"
            onClick={(e) => {
              e.preventDefault();
              void out(signUp);
            }}
          >
            Sign up with your team code
          </Link>
        </span>
      }
      viewKey={view}
      dir={dir}
      stageRef={stageRef}
    >
      <div className="ch-au-form" data-ch-code={failed ? 'CH-15292' : 'CH-15960'}>
        {failed ? (
          <>
            <h1>We couldn’t check your approval</h1>
            <div className="ch-au-err">
              <AuthNotice tone="danger">Nothing was changed. Try again in a moment.</AuthNotice>
            </div>
          </>
        ) : (
          <>
            <h1>Waiting for approval</h1>
            <p className="ch-au-sub">
              {programName ? (
                <>
                  Your request to join <b className="ch-au-who">{programName}</b> as an assistant coach has been sent.
                </>
              ) : (
                'Your account is created and your request has been sent.'
              )}
            </p>
            {/* Where the request stands, as the three steps it really has. Only the first has a date of its own: the account's. */}
            <Pass
              seal={<Icon icon={ClipboardList} size={22} />}
              team={programName ?? 'Coaching staff'}
              fields={[['Joining as', 'Assistant coach']]}
              flat
            >
            <ol className="ch-au-steps" aria-label="Your request">
              <li data-state="done">
                <span className="ch-au-steps__mark" aria-hidden="true">
                  <Icon icon={Check} size={14} />
                </span>
                <div>
                  <b>Your coach account is made</b>
                  {madeOn && <span>{madeOn}</span>}
                </div>
              </li>
              <li data-state="now" aria-current="step">
                <span className="ch-au-steps__mark" aria-hidden="true" />
                <div>
                  <b>Your head coach approves it</b>
                  <span>From the team’s settings in GolfHelm</span>
                  <span role="status" aria-live="polite">
                    {pending ? 'Checking…' : checkedAt ? 'Checked just now. Nothing yet.' : 'Waiting for their answer'}
                  </span>
                </div>
              </li>
              <li data-state="next">
                <span className="ch-au-steps__mark" aria-hidden="true" />
                <div>
                  <b>{programName ?? 'The team'} opens here</b>
                  <span>The roster, calendar and stats, the moment they approve</span>
                </div>
              </li>
            </ol>
            </Pass>
          </>
        )}
        {signOutFailed && (
          <div className="ch-au-err">
            <AuthNotice tone="danger" code="CH-15962">
              We couldn’t sign you out. Try again.
            </AuthNotice>
          </div>
        )}
        <GateKey data-ctl="CTL-P015-002" idle={failed ? 'Try again' : 'Check again'} working="Checking…" busy={pending} type="button" onClick={look} code="CH-15961" />
        <p className="ch-au-alt">
          <button data-ctl="CTL-P015-003" type="button" className="ch-au-linkbtn" onClick={() => void out()} disabled={signingOut}>
            {signingOut ? 'Signing out…' : 'Sign out'}
          </button>
        </p>
        {!failed && <p className="ch-au-body ch-au-body--foot">Nothing else is needed from you. We check again when you come back to this page.</p>}
      </div>
    </GateFrame>
  );
}
