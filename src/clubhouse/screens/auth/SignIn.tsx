'use client';

import { ChevronLeft, ChevronRight, Flag, Ticket } from 'lucide-react';
import Link from 'next/link';
import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useChReducedMotion } from '../../lib/reduced-motion';
import { BrassSeat } from '../../ui/Brass';
import { Icon } from '../../ui/Icon';
import { Swap } from '../../ui/Swap';
import { AuthFrame, type AuthPhase } from './AuthFrame';
import { useAuthView } from './auth-view';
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
 * On the phone the sheet hugs what it holds and the course takes the rest of the screen, with GolfHelm's lockup in its
 * lower left (P015 first run, 2026-12-13). In the app, the launch screen (an ivory screen with the Helm mark, held two
 * seconds natively) fades straight to this.
 */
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
  const { view, dir, moved, entry, openForgot, showSent, backToForgot, backToSignIn } = useAuthView(glide.capture);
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
  // P015-A2: the sheet takes a few percent of the light outside.
  const tint = hour === null ? null : paperTint(hour);

  return (
    <AuthFrame screen="signin" phase={phase} hug>
      <a data-ctl="CTL-P015-026" className="ch-au-skip" href="#ch-au-form" data-ch-code="CH-15801">
        Skip to sign in
      </a>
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
      <main ref={panelRef} data-fw-keyboard-aware="" className="ch-au-panel" style={tint ? ({ ['--ch-au-paper' as string]: tint } as CSSProperties) : undefined} aria-label={view === 'signin' ? 'Sign in' : 'Reset your password'} aria-hidden={opening || undefined} inert={opening || undefined}>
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
          <Swap key={entry} swapKey={view} kind="slide" dir={dir} className="ch-au-views">
            {view === 'signin' ? (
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
                focusOnMount={moved}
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
              <ResetSent email={sentTo} focusOnMount={moved} onBack={backToSignIn} onFix={backToForgot} requestReset={requestReset} />
            )}
          </Swap>
        </div>
        <div className="ch-au-bottom">
          {/* The other two ways in, each saying who it is for. Web only: both make an account, and the app never creates one
              (owner, 2026-12-14; App Review refused it before). They belong to signing in: the reset form is about one thing,
              so they step out of it and their place is held. */}
          <div className="ch-au-ways" data-ch-web-only="" data-away={view === 'signin' ? undefined : ''} inert={view !== 'signin'}>
            {!native && (
              <Link data-ctl="CTL-P015-093" data-ch-web-only="" href="/golf/join" className="ch-au-way ch-br-rim ch-br-press" data-ch-press-scale=".98" id="helm.auth.signin.joinCode" data-helm-id="helm.auth.signin.joinCode" aria-labelledby="ch-au-way-code" aria-describedby="ch-au-way-code-s">
                <BrassSeat icon={Ticket} />
                <b id="ch-au-way-code">Have a team code?</b>
                <em id="ch-au-way-code-s">Join the team your coach set up</em>
                <Icon icon={ChevronRight} size={16} />
              </Link>
            )}
            {!native && (
              <Link data-ctl="CTL-P015-028" data-ch-web-only="" href={signupHref} className="ch-au-way ch-br-rim ch-br-press" data-ch-press-scale=".98" aria-labelledby="ch-au-way-new" aria-describedby="ch-au-way-new-s">
                <BrassSeat icon={Flag} />
                <b id="ch-au-way-new">Create an account</b>
                <em id="ch-au-way-new-s">For new players and coaches</em>
                <Icon icon={ChevronRight} size={16} />
              </Link>
            )}
          </div>
          <div className="ch-au-foot">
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
      </main>
    </AuthFrame>
  );
}
