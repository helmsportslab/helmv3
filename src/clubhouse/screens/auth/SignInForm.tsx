'use client';

import { useIsPresent } from 'motion/react';
import { ArrowRight, Eye, EyeOff, LockKeyhole, Mail } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { PrefetchKind } from 'next/dist/client/components/router-reducer/router-reducer-types';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type MouseEvent, type RefObject } from 'react';
import { loginAction } from '@/app/golf/actions/auth';
import { logError } from '@/lib/error-logging';
import {
  EMPTY_FIELDS_MESSAGE,
  NETWORK_MESSAGE,
  SIGN_IN_LINK_ERRORS,
  SIGN_IN_NOTICES,
  STALE_BUNDLE_MESSAGE,
  UNEXPECTED_MESSAGE,
  getErrorMessage,
  hasReloadedForStaleBundle,
  isStaleBundleError,
  markReloadedForStaleBundle,
  resolveSignInHref,
  type InvalidField,
} from '@/lib/auth/golf-sign-in-logic';
import { haptic } from '../../lib/haptics';
import { CH_DUR_MS, CH_EASE_IOS_CSS } from '../../lib/motion';
import { useChReducedMotion } from '../../lib/reduced-motion';
import { BrassSeat } from '../../ui/Brass';
import { Icon } from '../../ui/Icon';
import { Tooltip } from '../../ui/Tooltip';
import { AuthKeyLabel } from './AuthKey';
import { AuthNotice, type AuthTone } from './AuthNotice';
import { useHydrated } from '../../lib/use-hydrated';
import { KB_LIFT_QUERY, openingDone } from './auth-motion';
import { lastEmail, rememberEmail } from './first-run';
import { isPlainClick } from './ForgotPassword';
import { failureFor, failureForServer, type SignInFailure } from './sign-in-state';
import { useGlide, type Glider } from './use-glide';
import { useQueryParam } from './use-query-param';
import { Input } from '../../ui/Input';

const ERROR_ID = 'golf-signin-error';
/** A done thing (an account made, a password reset) is positive; being signed out, or out of time, is only information. */
const NOTICE_TONE: Readonly<Record<string, AuthTone>> = { password_reset: 'positive', account_created: 'positive' };

/**
 * The sign-in form. What it does is exactly what the current form does
 * (`components/auth/golf-sign-in-form.tsx`): it calls the same `loginAction`
 * (which resets the shared idle marker in the response that sets the session
 * cookies, so middleware never signs a fresh session straight out), keeps the
 * invite's returnTo and the demo ref through the round trip, and reloads once
 * on a stale bundle. The words, the destinations and the stale-bundle guard come
 * from `@/lib/auth/golf-sign-in-logic`, shared with that form. Only the drawing
 * and the haptics are new.
 */
export interface SignInPreview {
  email?: string;
  failure?: SignInFailure;
}

/**
 * `signIn` is the server action by default; the preview and the tests hand in their own. `initial` is for the
 * preview only: it draws a chosen failure without a round trip.
 */
export function SignInForm({
  onOpening,
  signIn = loginAction,
  initial,
  navigate,
  onForgot,
  focusOnMount = false,
  stageRef,
  remember = false,
}: {
  onOpening: () => void;
  signIn?: typeof loginAction;
  initial?: SignInPreview;
  /** The preview replaces where a successful sign-in goes. */
  navigate?: (href: string) => void;
  /** CH-15920: "Forgot password?" opens the reset form in the panel, with what is typed in Email. Without it, the link navigates. */
  onForgot?: (email: string) => void;
  /** Come back to from the reset form (not first paint): the heading takes focus so the change is read out (CH-15820). */
  focusOnMount?: boolean;
  /** The centred stage the form sits in, which a refusal recentres (CH-15608). */
  stageRef?: RefObject<HTMLElement | null>;
  /** The App Store build: the last address that signed in on this device is filled in, and a new one kept (first-run.ts). */
  remember?: boolean;
}) {
  const [email, setEmail] = useState(initial?.email ?? '');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const [failure, setFailure] = useState<SignInFailure | null>(initial?.failure ?? null);
  // Bumped on every failed attempt so a repeated identical error still moves focus.
  const [errorNonce, setErrorNonce] = useState(0);
  const [showPassword, setShowPassword] = useState(false);
  // False in the server HTML and through hydration; gates submit so a pre-hydration tap cannot fire the action with React's empty
  // initial state (#1245). An external store, not an effect: a client navigation (Log in on the landing page) draws the form
  // already enabled, where an effect left Sign in grey for its first frames (owner, 2026-11-12: "landing > sign in glitchy").
  // On a cold load the post-hydration render runs after the hydration commit's effects, so the DOM values are adopted first.
  const hydrated = useHydrated();
  // Email and password are deliberately not behind useHydrationGuard: a read-only box in the server HTML is skipped by the
  // browser's and password managers' page-load fill, and sign in is where returning users rely on it. Submit is held instead.
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const submitRef = useRef<HTMLButtonElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const submitRowRef = useRef<HTMLDivElement>(null);
  const forgotBelowRef = useRef<HTMLAnchorElement>(null);
  const reduced = useChReducedMotion();
  const router = useRouter();
  // CH-15608: what a refusal moves (the button, the phone's forgot link and, on the desktop, the centred stage) glides there.
  const anchor = stageRef ?? formRef;
  const gliders = useMemo<Glider[]>(() => [{ ref: anchor }, { ref: submitRowRef, within: anchor }, { ref: forgotBelowRef, within: anchor }], [anchor]);
  const glide = useGlide(reduced, gliders);

  // /golf/login?returnTo=/golf/join/ABC123, and ?ref=coach_nick_rini for demo-login tracing: kept for the round trip.
  const returnTo = useQueryParam('returnTo');
  const refParam = useQueryParam('ref');
  // CH-15901: an invite or demo link's returnTo and ref are kept through the round trip.
  useEffect(() => {
    if (returnTo) sessionStorage.setItem('golf_login_returnTo', returnTo);
  }, [returnTo]);
  useEffect(() => {
    if (refParam) sessionStorage.setItem('golf_login_ref', refParam);
  }, [refParam]);

  // Said once: the notice is kept here and its key leaves the address, or a refresh, a restored tab or a bookmark says
  // "Your session ended" again long after it did (owner, 2026-12-23). returnTo and ref stay in the address.
  // A link that could not finish (`?error=auth_failed`) says so here too; it used to land on a plain sign-in page.
  const messageParam = useQueryParam('message');
  const errorParam = useQueryParam('error');
  const [messageKey, setMessageKey] = useState(messageParam);
  const [errorKey, setErrorKey] = useState(errorParam);
  if (messageParam && messageParam !== messageKey) setMessageKey(messageParam);
  if (errorParam && errorParam !== errorKey) setErrorKey(errorParam);
  useEffect(() => {
    if (!messageParam && !errorParam) return;
    const url = new URL(window.location.href);
    url.searchParams.delete('message');
    url.searchParams.delete('error');
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
  }, [messageParam, errorParam]);
  const linkError = errorKey ? SIGN_IN_LINK_ERRORS[errorKey] ?? null : null;
  const notice = linkError ?? (messageKey ? SIGN_IN_NOTICES[messageKey] ?? null : null);
  const noticeRef = useRef<HTMLDivElement>(null);
  // A `?message=` notice ("Your password was updated") can only be read after hydration, so it arrives under a page that
  // is already drawn and pushed the fields down in one jump. Now everything it moves is drawn where it was and slides to
  // its place over the base beat on the iOS curve (the same FLIP as a refusal, CH-15608), and the notice fades in: on the desktop the centred
  // stage recentres smoothly, on the phone the fields and Sign in move down together.
  useLayoutEffect(() => {
    const box = noticeRef.current;
    const form = formRef.current;
    if (!notice || !box || !form || reduced || typeof box.animate !== 'function') return;
    const moving = [anchor.current, ...[...form.children].filter((c) => c !== box)].filter((e): e is HTMLElement => e instanceof HTMLElement);
    const at = () => moving.map((e) => e.getBoundingClientRect().top);
    const after = at();
    box.style.display = 'none';
    const before = at();
    box.style.display = '';
    // The stage holds the form, so a child's own move is what is left after the stage's.
    const stageDy = before[0]! - after[0]!;
    moving.forEach((e, i) => {
      const dy = i === 0 ? stageDy : before[i]! - after[i]! - (anchor.current?.contains(e) ? stageDy : 0);
      if (Math.abs(dy) >= 1) e.animate([{ transform: `translateY(${dy}px)` }, { transform: 'translateY(0)' }], { duration: CH_DUR_MS.base, easing: CH_EASE_IOS_CSS });
    });
    box.animate([{ opacity: 0, transform: 'translateY(-4px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: CH_DUR_MS.quick, easing: CH_EASE_IOS_CSS, delay: CH_DUR_MS.quick / 2, fill: 'backwards' });
  }, [notice, reduced, anchor]);

  // A successful sign-in goes straight to the welcome: have its code ready before the tap needs it.
  useEffect(() => {
    router.prefetch('/golf/welcome');
  }, [router]);

  /**
   * #1245: adopt whatever is already in the inputs at mount. The inputs are controlled and seeded from `useState('')`;
   * anything that put text in the DOM before hydration (a fast typist on a cold load, a password manager, a test) is
   * invisible to React, hydration paints the empty state back over it, and the submit that follows would carry an empty
   * credential pair and record a failed attempt against a blank identity.
   */
  const adoptDomValues = useCallback(() => {
    // Read the boxes now, through their refs, not inside the state updater: an updater can run after React has put the
    // controlled (empty) value back, and would then adopt nothing.
    const typedEmail = emailRef.current?.value ?? '';
    const typedPassword = passwordRef.current?.value ?? '';
    if (typedEmail) setEmail((cur) => cur || typedEmail);
    if (typedPassword) setPassword((cur) => cur || typedPassword);
  }, []);
  useEffect(() => {
    adoptDomValues();
  }, [adoptDomValues]);

  useLayoutEffect(() => {
    if (errorNonce > 0) glide.play();
  }, [errorNonce, glide]);
  // In the panel's swap a view that comes back while it is still leaving is the same copy re-entering, not a new one: so
  // focus follows presence (never into the leaving copy) and the carried address is taken whenever it changes.
  const present = useIsPresent();
  useEffect(() => {
    if (present && focusOnMount) titleRef.current?.focus({ preventScroll: true });
  }, [present, focusOnMount]);
  // A returning person types only the password. Filled after hydration (the server cannot know it) and only into an empty
  // field; nothing takes focus, so no keyboard rises until they tap.
  // Read once, at mount: a later `initial` is the address carried back from the reset form, handled below.
  const mountEmail = useRef(initial?.email);
  useEffect(() => {
    if (!remember || mountEmail.current) return;
    const kept = lastEmail();
    if (kept) setEmail((cur) => cur || kept);
  }, [remember]);
  const carriedEmail = initial?.email;
  useEffect(() => {
    if (carriedEmail !== undefined) setEmail(carriedEmail);
  }, [carriedEmail]);

  // After a failed attempt focus moves to the field to fix: the one an empty-field refusal names, or Password after wrong
  // credentials (the address is usually right); role="alert" on the message covers the announcement.
  useEffect(() => {
    if (errorNonce === 0 || !failure?.field) return;
    (failure.field === 'email' ? emailRef.current : passwordRef.current)?.focus();
  }, [errorNonce, failure]);

  // With the keyboard up, bring the button into view so it is not hidden under it.
  const revealSubmit = () => {
    // On a touch phone the sheet rises over the keyboard with Sign in on it (SignIn's useKeyboardLift): a scroll 320ms
    // later was a second move after the sheet had settled (owner, 2026-10-16: "a slight delay with the animation").
    if (window.matchMedia?.(KB_LIFT_QUERY).matches) return;
    window.setTimeout(() => submitRef.current?.scrollIntoView({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' }), 320);
  };

  const fail = (f: SignInFailure) => {
    glide.capture();
    // CH-15703 a warning-toned refusal, CH-15704 a danger-toned one (failureFor picks the tone); CH-15802 it is read out.
    // A refusal of the form itself (empty fields) is silent: its notice and the focused field say it (Article XX).
    if (f.haptic) haptic(f.haptic);
    setFailure(f);
    setErrorNonce((n) => n + 1);
  };

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    // A disabled button cannot guard a second submit dispatched before React commits the busy state.
    if (inFlight.current) return;
    // Never hand the server an empty credential pair: it would say the password is wrong when nothing was sent, and
    // `login_attempts` would accrue a failure under a blank email, a bucket shared by everyone who hits this.
    // A password manager can fill the boxes without an input event, and Return sends the form with no press first: read them.
    const trimmedEmail = (email || emailRef.current?.value || '').trim();
    const sentPassword = password || passwordRef.current?.value || '';
    adoptDomValues();
    if (!trimmedEmail || !sentPassword) {
      fail({ message: EMPTY_FIELDS_MESSAGE, tone: 'danger', haptic: null, field: !trimmedEmail ? 'email' : 'password', code: 'CH-15101' });
      return;
    }
    // CH-15004 without a round trip: the device says it has no connection, so the attempt cannot reach the server. Sign in
    // stays pressable for when it comes back.
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      fail(failureFor(NETWORK_MESSAGE));
      return;
    }

    inFlight.current = true;
    setBusy(true);
    // The last refusal stays (stepped back) until this attempt answers: clearing it here pulled the button up under the
    // pointer, and the next refusal pushed it straight back down (CH-15608).
    // CH-15701: Sign in is tapped, silently: the attempt's answer is the one haptic (CH-15702 success, CH-15704 error), so
    // a press here would be a second for the same moment (haptics v2, one haptic per moment).

    try {
      const storedRef = sessionStorage.getItem('golf_login_ref') ?? undefined;
      const result = await signIn(trimmedEmail, sentPassword, storedRef);

      if (!result.success) {
        fail(failureForServer(result.error || 'Login failed', getErrorMessage(result.error || 'Login failed')));
        inFlight.current = false;
        setBusy(false);
        return;
      }

      // CH-15702: a sign-in lands; CH-15902: where it goes is decided once, for both forms (below).
      haptic('success');
      // The app keeps the address for next time (first-run.ts).
      if (remember) rememberEmail(trimmedEmail);
      // No router.refresh() here: refreshing /golf/login with the new session makes the proxy redirect the signed-in
      // user to /golf/dashboard, which painted the dashboard skeleton and a blank Home before the welcome (swap audit
      // F-29). The push below is a fresh dynamic request, so it carries the new cookies; give them a beat to settle
      // (100ms, inside the opening's own wait on the way to the welcome, so it adds nothing there).
      const storedReturnTo = sessionStorage.getItem('golf_login_returnTo');
      // The ref has been forwarded to the server; a returnTo is spent whichever branch used it or dropped it.
      sessionStorage.removeItem('golf_login_ref');
      const href = resolveSignInHref(result.redirectTo, storedReturnTo);
      if (storedReturnTo) sessionStorage.removeItem('golf_login_returnTo');

      // The form leaves and the course takes the frame the moment the sign-in lands (owner, 2026-10-16: it "stalls for
      // a second" after Sign in), before the welcome route draws itself; onboarding has no name to greet yet, so it
      // goes straight there.
      // The welcome is asked for once the panel has left (openingDone), and fetched from now, alongside the opening: the
      // exact address, `?next=` and all, which the prefetch on mount (a bare /golf/welcome, signed out) never matched, and
      // in full, the greeting with it (the welcome only reads), so the route arrives drawn in one piece and the greeting
      // does not stream in later over a course that is already moving.
      if (href.startsWith('/golf/welcome')) {
        if (!navigate) router.prefetch(href, { kind: PrefetchKind.FULL });
        const panel = formRef.current?.closest('.ch-au')?.querySelector('.ch-au-panel');
        const left = openingDone(panel, reduced);
        onOpening();
        await Promise.all([left, new Promise((resolve) => setTimeout(resolve, 100))]);
      } else {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      if (navigate) navigate(href);
      else router.push(href);
    } catch (err) {
      // "An unexpected response was received from the server" is Next's message for a Server Action whose response it
      // could not parse. It is not a login failure, and pressing the same button again reproduces it: the client is
      // holding something it cannot use, and one reload replaces it (once per tab, so a broken deploy cannot loop).
      const message = err instanceof Error ? err.message : String(err);
      const stale = isStaleBundleError(message);
      // CH-15906: a stale bundle reloads the page once per tab, silently.
      if (stale && !hasReloadedForStaleBundle()) {
        markReloadedForStaleBundle();
        logError(err instanceof Error ? err : new Error(message), { component: 'ClubhouseSignInForm', action: 'loginAction.staleBundle', sport: 'golf' }, 'low');
        window.location.reload();
        return;
      }
      logError(err instanceof Error ? err : new Error(String(err)), { component: 'ClubhouseSignInForm', action: 'loginAction', sport: 'golf' }, 'high');
      fail(failureFor(stale ? STALE_BUNDLE_MESSAGE : UNEXPECTED_MESSAGE));
      inFlight.current = false;
      setBusy(false);
    }
    // On success the loading state stays: we are navigating away.
  }

  const field: InvalidField = failure?.field ?? null;
  const emailInvalid = field === 'email' || field === 'both';
  const passwordInvalid = field === 'password' || field === 'both';
  const describedBy = failure ? ERROR_ID : undefined;
  // CH-15609: a refusal about the fields shakes them once (credentials, or an empty field). The name alternates so a second
  // refusal restarts the animation; reduced motion holds them still (the shake token is 1ms).
  const shake = errorNonce > 0 && field ? (errorNonce % 2 ? 'a' : 'b') : undefined;
  const openForgot = (e: MouseEvent<HTMLAnchorElement>) => {
    if (!onForgot || !isPlainClick(e)) return;
    e.preventDefault();
    onForgot(email.trim());
  };
  // CH-15920: the href stays today's reset page, for a new tab and for no JavaScript; a plain click opens the panel's.
  const forgot = (cls: string, ref?: RefObject<HTMLAnchorElement | null>, helmId?: string) => (
    <Link data-ctl="CTL-P015-031" ref={ref} href="/golf/forgot-password" className={`ch-au-forgot ${cls}`} onClick={openForgot} id={helmId} data-helm-id={helmId}>
      Forgot password?
    </Link>
  );

  return (
    <form data-ctl="CTL-P015-032"
      ref={formRef}
      className="ch-au-form"
      onSubmit={handleSubmit}
      // A password manager can fill fields without firing React's onChange, leaving a visibly filled form behind a disabled button.
      onFocus={adoptDomValues}
      onPointerDown={adoptDomValues}
      noValidate
      aria-label="Sign in to GolfHelm"
    >
      <h1 ref={titleRef} tabIndex={-1}>
        Sign in
      </h1>
      {notice && (
        <div ref={noticeRef} className="ch-au-notice-top">
          <AuthNotice tone={linkError ? 'warning' : NOTICE_TONE[messageKey ?? ''] ?? 'info'} code="CH-15904">
            {notice}
          </AuthNotice>
        </div>
      )}
      {/* P015-A3: one refusal anatomy. A ring marks only the field the error names (an empty field); wrong credentials
          name neither, so the flush notice under the fields says it and both stay marked invalid for assistive tech. */}
      <div className="ch-au-fields" data-shake={shake} data-ch-code={shake ? 'CH-15609' : undefined}>
        <div className="ch-au-field">
          <label className="ch-au-label" htmlFor="golf-signin-email">
            Email
          </label>
          <div className="ch-au-input" data-seat="" data-invalid={field === 'email' ? 'true' : undefined}>
            <BrassSeat icon={Mail} size={28} />
            <Input
              kind="email"
              ref={emailRef}
              id="golf-signin-email"
              data-helm-id="helm.auth.signin.email"
              // CH-15910: Enter in Email moves to Password (the email kind's "next"); Enter in Password signs in.
              autoComplete="username"
              required
              aria-required="true"
              aria-invalid={emailInvalid || undefined}
              aria-describedby={describedBy}
              placeholder="Email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              onFocus={revealSubmit}
              onKeyDown={(e) => {
                // "next" on the keyboard moves to the password row instead of attempting an implicit submit.
                if (e.key === 'Enter') {
                  e.preventDefault();
                  passwordRef.current?.focus();
                }
              }}
            />
          </div>
        </div>
        <div className="ch-au-field ch-au-pw">
          <label className="ch-au-label" htmlFor="golf-signin-password">
            Password
          </label>
          {forgot('ch-au-forgot--field')}
          <div className="ch-au-input" data-seat="" data-invalid={field === 'password' ? 'true' : undefined}>
            <BrassSeat icon={LockKeyhole} size={28} />
            <Input
              kind="password"
              ref={passwordRef}
              id="golf-signin-password"
              data-helm-id="helm.auth.signin.password"
              placeholder="Password"
              type={showPassword ? 'text' : 'password'}
              required
              aria-required="true"
              aria-invalid={passwordInvalid || undefined}
              aria-describedby={describedBy}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onFocus={revealSubmit}
            />
            {/* CH-15805: a named, pressed-state button with a hit area past 44px. CH-15610: the eye turns, crossfading to its slashed state. */}
            <Tooltip>
              <button data-ctl="CTL-P015-033" type="button" id="helm.auth.signin.reveal" data-helm-id="helm.auth.signin.reveal" className="ch-au-eye" aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword} aria-controls="golf-signin-password" onClick={() => {
                  haptic('select');
                  setShowPassword((v) => !v);
                }}>
                <Icon icon={Eye} size={16} className="ch-au-eye__show" />
                <Icon icon={EyeOff} size={16} className="ch-au-eye__hide" />
              </button>
            </Tooltip>
          </div>
        </div>
      </div>
      {failure && (
        // A new refusal is a new node, so it is announced again; while the next attempt is in flight this one steps back.
        <div className="ch-au-err" key={errorNonce} data-stale={busy ? '' : undefined} data-helm-id="helm.auth.signin.error">
          <AuthNotice tone={failure.tone} id={ERROR_ID} code={failure.code}>
            {failure.message}
            {failure.detail && (
              <>
                <br />
                {failure.detail}
              </>
            )}
          </AuthNotice>
        </div>
      )}
      <div className="ch-au-submit" ref={submitRowRef}>
        {/* Held until hydrated (a press before then was a native form post), but drawn lit: drawn unlit, the key lit itself
            at hydration on every load of sign in, a flash that read as the page changing its mind (auth.css). */}
        <button data-ctl="CTL-P015-034" ref={submitRef} type="submit" id="helm.auth.signin.submit" data-helm-id="helm.auth.signin.submit" className="ch-btn ch-btn--primary ch-btn--lg" disabled={!hydrated || busy} data-ch-prehydrate={hydrated ? undefined : ''} aria-busy={busy || undefined} data-ch-code={busy ? 'CH-15402' : undefined}>
          <AuthKeyLabel busy={busy} idle="Sign in" working="Signing in…" />
          <span className="ch-au-go" data-busy={busy ? '' : undefined} aria-hidden="true">
            <Icon icon={ArrowRight} size={16} />
          </span>
        </button>
      </div>
      {forgot('ch-au-forgot--below', forgotBelowRef, 'helm.auth.signin.forgot')}
    </form>
  );
}
