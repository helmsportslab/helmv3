'use client';

import { ChevronLeft } from 'lucide-react';
import Link from 'next/link';
import { useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { useChReducedMotion } from '../../lib/reduced-motion';
import { useHydrated } from '../../lib/use-hydrated';
import { Icon } from '../../ui/Icon';
import { Swap } from '../../ui/Swap';
import { AuthFrame, type AuthPhase } from './AuthFrame';
import { useAuthView } from './auth-view';
import { INTRO_BOOT_ATTR, markIntroSeen, wantsIntro } from './first-run';
import { FirstRunIntro } from './FirstRunIntro';
import { ResetForm, ResetSent } from './ForgotPassword';
import { SceneMount } from './SceneMount';
import { SignInForm, type SignInPreview } from './SignInForm';
import type { loginAction, requestPasswordResetAction } from '@/app/golf/actions/auth';
import { isDarkSky, paperTint } from './scene-sky';
import { useGlide, type Glider } from './use-glide';
import { useKeyboardLift } from './use-keyboard-lift';
import { useNativeShell } from './use-native-shell';
import { useSkyHour } from './use-hour';
import { useQueryParam } from './use-query-param';
import { HelmMark } from '../../ui/HelmMark';

/**
 * /golf/login in Clubhouse: the painted course on the left and the form on the
 * right (a sheet under the course on a phone). When a sign-in lands, the form
 * leaves and the course takes the frame; the welcome route then draws itself
 * over the same frame. Everything that signs in is `SignInForm`.
 *
 * The panel also holds the reset form and its check-your-email (CH-15920, owner
 * 2026-10-07, up for owner review): the course stays put and the panel's content
 * slides between the views (CH-15612), the lockup and the panel's chrome still.
 *
 * In the App Store build the first open on a device starts on the first-run welcome (FirstRunIntro, first-run.ts) in
 * the same sheet; Continue slides to sign in, the course staying still. On the phone the sheet hugs what it holds and
 * the course takes the rest of the screen, with GolfHelm's lockup in its lower left (P015 first run, 2026-12-13).
 */
const never = () => () => {};
export function SignIn({
  signIn,
  requestReset,
  initial,
  navigate,
}: {
  signIn?: typeof loginAction;
  requestReset?: typeof requestPasswordResetAction;
  initial?: SignInPreview;
  navigate?: (href: string) => void;
} = {}) {
  const [phase, setPhase] = useState<AuthPhase>('login');
  const native = useNativeShell();
  const reduced = useChReducedMotion();
  // The stage is centred in the desktop panel: a view of another height recentres it, and it glides there (CH-15612).
  const stageRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  useKeyboardLift(panelRef);
  const stageGliders = useMemo<Glider[]>(() => [{ ref: stageRef }], []);
  const glide = useGlide(reduced, stageGliders);
  const { view, dir, moved, entry, openForgot, showSent, backToSignIn } = useAuthView(glide.capture);
  // The first-run welcome: read on the client only (the server draws sign in, and SkyScript's pre-paint stamp keeps that
  // hidden when the welcome will show). Once left, it stays left for this mount.
  const hydrated = useHydrated();
  const firstRun = useSyncExternalStore(never, () => wantsIntro(native, window.location.search), () => false);
  const [introLeft, setIntroLeft] = useState(false);
  const intro = firstRun && !introLeft;
  // On the phone Continue changes the sheet's height: it glides from its old top to its new one (FLIP), the course still.
  const sheetGliders = useMemo<Glider[]>(() => [{ ref: panelRef }], []);
  const sheetGlide = useGlide(reduced, sheetGliders);
  useLayoutEffect(() => {
    if (introLeft) sheetGlide.play();
  }, [introLeft, sheetGlide]);
  useLayoutEffect(() => {
    if (hydrated) document.documentElement.removeAttribute(INTRO_BOOT_ATTR);
  }, [hydrated]);
  // Light status-bar glyphs over the course in both themes (CapacitorProvider watches data-status-bar); what was there
  // comes back when sign in unmounts, as the phone frame's edges do (lib/phone-edges.ts).
  useLayoutEffect(() => {
    const html = document.documentElement;
    const was = html.dataset.statusBar;
    html.dataset.statusBar = 'light';
    return () => {
      if (was === undefined) delete html.dataset.statusBar;
      else html.dataset.statusBar = was;
    };
  }, []);
  // Continue's light tap is its own (a primary Button).
  const leaveIntro = () => {
    markIntroSeen();
    sheetGlide.capture();
    setIntroLeft(true);
  };
  // The address travels between the views, so it is typed once.
  const [carried, setCarried] = useState('');
  const [sentTo, setSentTo] = useState('');
  useLayoutEffect(() => {
    if (moved) glide.play();
  }, [view, moved, glide]);
  const returnTo = useQueryParam('returnTo');
  const signupHref = returnTo ? `/golf/signup?returnTo=${encodeURIComponent(returnTo)}` : '/golf/signup';
  const opening = phase === 'opening';
  // P015-A1: the sun decides dusk, as it does for the sky behind.
  const hour = useSkyHour();
  // At dusk and night the course's type takes the dark-sky inks, as the welcome's does.
  const dark = hour !== null && isDarkSky(hour);
  const swapKey = intro ? 'intro' : view;
  // P015-A2: the sheet takes a few percent of the light outside.
  const tint = hour === null ? null : paperTint(hour);

  return (
    <AuthFrame screen="signin" phase={phase} firstRun={intro ? 'intro' : 'signin'}>
      {!intro && (
        <a data-ctl="CTL-P015-026" className="ch-au-skip" href="#ch-au-form" data-ch-code="CH-15801">
          Skip to sign in
        </a>
      )}
      <div className="ch-au-photo" aria-hidden="true" data-ch-code="CH-15804" data-dark={dark ? '' : undefined}>
        <SceneMount camera="rest" />
        <div className="ch-au-veil" />
        <div className="ch-au-say">
          <h2>GolfHelm for college golf.</h2>
          <p>
            <i />
            Rounds, stats, travel and qualifiers in one place
          </p>
        </div>
      </div>
      {/* Phone: a shade under the status bar so its light glyphs read over any sky, and the course's share of the screen
          above the sheet, holding the lockup in its lower left (auth.css, first run). Decorative: the sheet names the app. */}
      <div className="ch-au-scrim" aria-hidden="true" />
      <div className="ch-au-art" aria-hidden="true">
        <div className="ch-au-lockup">
          <div className="ch-au-lockup__mark">
            <HelmMark size={28} />
            <span>
              Golf<b>Helm</b>
            </span>
          </div>
          <p className="ch-au-lockup__say">GolfHelm for college golf.</p>
        </div>
      </div>
      {/* Desk: the frame's green between the course and the form; it slides off with the panel (auth.css, the seam). */}
      <div className="ch-au-seam" aria-hidden="true" />
      {/* data-fw-keyboard-aware: the sheet lifts itself over the keyboard, so the iOS shell does not scroll the field (GateFrame). */}
      <main ref={panelRef} data-fw-keyboard-aware="" className="ch-au-panel" style={tint ? ({ ['--ch-au-paper' as string]: tint } as CSSProperties) : undefined} aria-label={intro ? 'Welcome to GolfHelm' : view === 'signin' ? 'Sign in' : 'Reset your password'} aria-hidden={opening || undefined} inert={opening || undefined}>
        <div className="ch-au-top">
          {/* The App Store build has no marketing home to go back to (the proxy sends "/" straight back here), and no sign-up (Guideline 3.1.1).
              CH-15611: hovered, its chevron leans back the way it goes; pressed, it tints. */}
          {!native && (
            <Link data-ctl="CTL-P015-027" data-ch-web-only="" href="/" className="ch-au-back" aria-label="Back to home" data-ch-code="CH-15905">
              <Icon icon={ChevronLeft} size={16} />
              Home
            </Link>
          )}
        </div>
        <div className="ch-au-stage" id="ch-au-form" ref={stageRef}>
          <div className="ch-au-lock">
            <HelmMark size={46} />
            <span>
              Golf<b>Helm</b>
            </span>
          </div>
          {/* CH-15612: the views slide 12px the way the person is going (on to the reset form and the email, back to sign
              in) and crossfade; the leaving one is hidden from assistive technology at once (CH-15820). Keyed by the view the
              page opened on, so a load straight onto the reset form draws it in place (auth-view.ts). */}
          <Swap key={entry} swapKey={swapKey} kind="slide" dir={dir} className="ch-au-views">
            {intro ? (
              <FirstRunIntro onContinue={leaveIntro} />
            ) : view === 'signin' ? (
              <SignInForm
                onOpening={() => setPhase('opening')}
                signIn={signIn}
                // Back from the reset form, the address comes back with it; the first paint draws what the preview asked for.
                initial={moved ? { email: carried } : initial}
                navigate={navigate}
                onForgot={(email) => {
                  setCarried(email);
                  openForgot();
                }}
                focusOnMount={moved || introLeft}
                stageRef={stageRef}
                remember={native}
              />
            ) : view === 'forgot' ? (
              <ResetForm
                initialEmail={carried}
                focusOnMount={moved}
                stageRef={stageRef}
                requestReset={requestReset}
                onSent={(email) => {
                  setSentTo(email);
                  setCarried(email);
                  showSent();
                }}
                onBack={(email) => {
                  setCarried(email);
                  backToSignIn();
                }}
              />
            ) : (
              <ResetSent email={sentTo} focusOnMount={moved} onBack={backToSignIn} />
            )}
          </Swap>
        </div>
        {!intro && (
          <div className="ch-au-bottom">
            <div className="ch-au-foot">
              {/* A player or coach holding a team code starts there (owner, 2026-12-13): quiet, under sign in, in the app too. */}
              <Link data-ctl="CTL-P015-093" href="/golf/join" className="ch-au-join" id="helm.auth.signin.joinCode" data-helm-id="helm.auth.signin.joinCode">
                Have a team code?
              </Link>
              {!native && (
                <span data-ch-web-only="">
                  New here? <Link data-ctl="CTL-P015-028" href={signupHref}>Create an account</Link>
                </span>
              )}
              <span className="ch-au-legal">
                <Link data-ctl="CTL-P015-029" href="/privacy">Privacy</Link>
                <span aria-hidden="true">·</span>
                <Link data-ctl="CTL-P015-030" href="/terms">Terms</Link>
              </span>
            </div>
            <div className="ch-au-hsl">
              <img src="/clubhouse/auth/helm-sports-labs-mark.png" alt="" width={18} height={18} />A Helm Sports Labs product
            </div>
          </div>
        )}
      </main>
    </AuthFrame>
  );
}
