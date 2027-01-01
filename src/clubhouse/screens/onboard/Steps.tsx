'use client';

import {
  ArrowRight,
  ArrowUpRight,
  Bell,
  BookOpen,
  CalendarDays,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Circle,
  CircleAlert,
  CircleCheck,
  ClipboardList,
  Eye,
  EyeOff,
  Flag,
  ImagePlus,
  KeyRound,
  Landmark,
  Mail,
  Minus,
  Plus,
  Send,
  Smartphone,
  Users,
  WifiOff,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from 'react';
import { Avatar } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { IconSwap } from '../../ui/IconSwap';
import { NoData } from '../../ui/NoData';
import { Spinner } from '../../ui/Spinner';
import { Tooltip } from '../../ui/Tooltip';
import { formatHcp } from '../../lib/format';
import { haptic } from '../../lib/haptics';
import { NextUp } from '../auth/Arrival';
import { AuthNotice } from '../auth/AuthNotice';
import { Pass } from '../auth/Pass';
import { greetingWord } from '../auth/scene-sky';
import { saveDraftNow, useFlowHold, type Draft } from './flow';
import {
  CODE_SLOTS,
  EMAIL_RE,
  HCP_MAX,
  HCP_MIN,
  REQUEST_TITLE,
  accountErrorFor,
  clampHcp,
  classOf,
  cleanCity,
  cleanState,
  codeAutoChecks,
  codeCanSubmit,
  gradYears,
  hcpWords,
  hometownProblem,
  lookalikeHint,
  needsGuardianConsent,
  passwordProblem,
  passwordRules,
  passwordScore,
  photoProblem,
  requestProblem,
  slotCount,
  type AccountError,
  type OnboardPath,
  type OnboardStep,
  type RequestWho,
  yearsToGo,
} from './logic';
import { useOnboardWrites } from './writes-context';
import { codeFromEntry } from '../auth/join-state';
import { APP_STORE_CODE, APP_STORE_URL, useAppPlace } from '../../lib/app-store';
import { useNativeShell } from '../auth/use-native-shell';
import { useSettle } from '../auth/use-glide';
import { useChReducedMotion } from '../../lib/reduced-motion';
import { APP_JOIN_LINE, joinReason } from './join-reason';
import { Input, Textarea } from '../../ui/Input';
import { AUTH_FAILURE_COPY } from '../../ui/auth-copy';

export interface StepProps {
  d: Draft;
  hist: OnboardStep[];
  up: (patch: Partial<Draft>) => void;
  next: (patch?: Partial<Draft>, to?: OnboardStep) => void;
  back: (() => void) | null;
  dir: 'fwd' | 'back';
  path: OnboardPath;
  /** The viewer's hour, or null on the server and during hydration. */
  hour: number | null;
  now: Date;
  phone: boolean;
  /** The hand-off into the app: the card lifts, the course folds, then the route changes. */
  finish: (href: string) => void;
  /** Takes sign-up's question entries off the browser's history before the page leaves it for good (flow.ts). */
  leave: () => Promise<void>;
  /** The sign-in link, carrying the invite back if there was one. */
  signInHref: string;
}

/** The pause after the eighth character before the code checks itself (design: 800ms). */
const CODE_PAUSE_MS = 800;
/** A choice advances after its tick has been seen (design: 260 to 280ms). */
export const CHOICE_MS = 270;

/** What moves when an answer changes the question on show: its parts, theirs, and a field's own (a refusal under a box moves what follows it). */
const Q_PARTS = ':scope > *, :scope > .ch-ox-body > *, :scope > .ch-ox-body > .ch-ox-fields > *, :scope > .ch-ox-body > .ch-ox-fields > * > *';

export function Q({
  eyebrow,
  title,
  sub,
  children,
  onSubmit,
  back,
  hold = false,
  dir,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  sub?: ReactNode;
  children?: ReactNode;
  onSubmit?: () => void;
  back?: (() => void) | null;
  /** A write is in flight: Back waits for its answer, so the account, the profile or the request it makes lands where it belongs. */
  hold?: boolean;
  dir: 'fwd' | 'back';
}) {
  const id = useId();
  // The browser's Back and the phone's back swipe wait too (flow.ts).
  useFlowHold(hold);
  const form = useRef<HTMLFormElement>(null);
  useSettle(form, useChReducedMotion(), Q_PARTS);
  return (
    <form
      ref={form}
      className="ch-ox-q"
      data-dir={dir}
      aria-labelledby={`${id}-h`}
      noValidate
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        onSubmit?.();
      }}
    >
      {back && (
        <button data-ctl="CTL-P015-056" type="button" className="ch-ox-back" onClick={back} disabled={hold}>
          <Icon icon={ChevronLeft} size={16} />
          Back
        </button>
      )}
      {eyebrow && <div className="ch-ox-eyebrow">{eyebrow}</div>}
      <h1 className="ch-ox-h1" id={`${id}-h`} tabIndex={-1}>
        {title}
      </h1>
      {sub && <p className="ch-ox-sub">{sub}</p>}
      {children}
    </form>
  );
}

export function Act({ label = 'Continue', disabled, busy, busyLabel, icon = ArrowRight, children, phone }: { label?: string; disabled?: boolean; busy?: boolean; busyLabel?: string; icon?: typeof ArrowRight; children?: ReactNode; phone: boolean }) {
  return (
    <div className="ch-ox-act">
      <Button data-ctl="CTL-P015-057" type="submit" variant="primary" size="lg" rightIcon={icon} busy={busy} disabled={disabled}>
        {busy ? busyLabel ?? label : label}
      </Button>
      {!disabled && !busy && !phone && (
        <span className="ch-ox-enter" aria-hidden="true">
          or press <kbd>Return</kbd>
        </span>
      )}
      {children}
    </div>
  );
}

/** A refused answer puts the cursor in the field it names (CH-15624), as sign in does (CH-15802): after the render that marks it, so the field is read out with its error. */
export const focusField = (id: string) => setTimeout(() => document.getElementById(id)?.focus(), 0);

const Tick = () => (
  <span className="ch-ox-tick" aria-hidden="true">
    <Icon icon={Check} size={12} />
  </span>
);

function Who({ d, path }: { d: Draft; path: OnboardPath }) {
  const name = `${d.first} ${d.last}`.trim();
  const role = path === 'staff' ? 'Assistant coach' : path === 'player' ? 'Player' : 'New member';
  const team = d.teamName ?? (path === 'staff' ? 'Coaching staff' : 'GolfHelm');
  return (
    <>
      {name ? <Avatar name={name} size={22} /> : null}
      <span>
        {role} · {team}
      </span>
    </>
  );
}

// ── Intro ────────────────────────────────────────────────────────────────────

/** The phone's way back to sign in (wave 10): the top bar's pill is hidden at phone widths (onboard.css), and a returning player can land here from an invite link. */
const SignInLine = ({ href, 'data-ctl': ctl }: { href: string; 'data-ctl'?: string }) => (
  <p className="ch-ox-signin-m">
    Already a member? <Link data-ctl={ctl ?? 'CTL-P015-058'} href={href}>Sign in</Link>
  </p>
);

export function Intro({ d, next, hour, dir, signInHref }: StepProps) {
  // Arrived from an invite link: the code is already here, so the first screen is the invitation.
  if (d.code && d.intent !== 'request') {
    return (
      <Q dir={dir} eyebrow={hour === null ? undefined : greetingWord(hour)} title="You’ve been invited to a team." sub="Your coach sent you a team code. Set up your account and you’ll be with the team in about two minutes." onSubmit={() => next({ intent: 'code' })}>
        <div className="ch-ox-act">
          <Button data-ctl="CTL-P015-059" type="submit" variant="primary" size="lg" rightIcon={ArrowRight}>
            Accept invite
          </Button>
        </div>
        <SignInLine data-ctl="CTL-P015-060" href={signInHref} />
      </Q>
    );
  }
  return (
    <Q dir={dir} eyebrow={hour === null ? undefined : greetingWord(hour)} title="Welcome to the clubhouse." sub="GolfHelm keeps your team’s rounds, stats, travel and qualifiers in one place. Let’s get you in.">
      <div className="ch-ox-body">
        <div className="ch-ox-choice" role="group" aria-label="How are you joining">
          <button data-ctl="CTL-P015-061" type="button" className="ch-ox-card" onClick={() => next({ intent: 'code' })}>
            <span className="ch-ox-art">
              <Icon icon={KeyRound} size={24} />
            </span>
            <div>
              <b>I have a team code</b>
              <p>From your coach. Setup takes about two minutes.</p>
            </div>
            <span className="ch-ox-card__go">
              Enter code
              <Icon icon={ArrowRight} size={14} />
            </span>
          </button>
          <button data-ctl="CTL-P015-062" type="button" className="ch-ox-card" onClick={() => next({ intent: 'request' })}>
            <span className="ch-ox-art">
              <Icon icon={Mail} size={24} />
            </span>
            <div>
              <b>I need access</b>
              <p>For coaches, athletic directors, and players whose coach isn’t here yet.</p>
            </div>
            <span className="ch-ox-card__go">
              Request access
              <Icon icon={ArrowRight} size={14} />
            </span>
          </button>
        </div>
      </div>
      <SignInLine data-ctl="CTL-P015-063" href={signInHref} />
    </Q>
  );
}

/** Words the answer on this screen just changed: they fade in where the old ones stood. */
const Fresh = ({ on, children }: { on: string; children: ReactNode }) => (
  <span key={on} className="ch-ox-in">
    {children}
  </span>
);

// ── Team code ────────────────────────────────────────────────────────────────

type CodeState = 'idle' | 'checking' | 'ok' | 'error' | 'net';

export function Code({ d, up, next, back, dir, phone }: StepProps) {
  const { checkCode } = useOnboardWrites();
  const [focus, setFocus] = useState(false);
  const [st, setSt] = useState<CodeState>(d.kind ? 'ok' : 'idle');
  const input = useRef<HTMLInputElement>(null);
  const seq = useRef(0);

  // `asked`: the person pressed Continue (or Try again). The typing-pause check is silent: its answer shows in the slots,
  // and a haptic nobody asked for mid-typing is noise (Article XX: never while typing).
  const run = async (code: string, asked: boolean) => {
    const mine = ++seq.current;
    setSt('checking');
    const r = await checkCode(code);
    if (mine !== seq.current) return;
    if (r.kind === 'ok') {
      setSt('ok');
      up({ kind: r.code, teamName: r.teamName, code });
      if (asked) haptic('success');
    } else if (r.kind === 'bad') {
      setSt('error');
      if (asked) haptic('error');
    } else {
      setSt('net');
      if (asked) haptic('error');
    }
  };

  // Eight characters and a pause: check it. Any other length waits for Continue, so a 9-character code is not checked at 8.
  useEffect(() => {
    if (d.kind || !codeAutoChecks(d.code) || st !== 'idle') return;
    const t = setTimeout(() => void run(d.code, false), CODE_PAUSE_MS);
    return () => clearTimeout(t);
    // run is stable for this purpose; re-arm only when the code changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d.code, d.kind, st]);

  useEffect(() => {
    if (!phone && !d.kind) input.current?.focus();
  }, [phone, d.kind]);

  const set = (v: string) => {
    seq.current++;
    // A pasted invite link becomes the code it carries; spaces, dashes and case are dropped (codeFromEntry).
    up({ code: codeFromEntry(v), kind: null, teamName: null });
    setSt('idle');
  };
  const submit = () => {
    if (d.kind) {
      next();
      return;
    }
    if (codeCanSubmit(d.code) && st !== 'checking') void run(d.code, true);
  };

  const n = slotCount(d.code);
  const chars = d.code.split('');
  const slots: Array<number | 'dash'> = [0, 1, 2, 3, 'dash', ...Array.from({ length: n - 4 }, (_, i) => i + 4)];
  const staff = d.kind === 'staff';
  const title = !d.kind ? 'Enter your team code.' : staff ? 'You’re invited to the coaching staff.' : `Welcome to ${d.teamName ?? 'your team'}.`;
  const sub = !d.kind
    ? 'Letters and numbers from your coach. Case doesn’t matter.'
    : staff
      ? 'Your head coach invited you as an assistant coach. You’ll have full access to the team when you finish.'
      : 'You’ll join the roster when you finish setting up.';

  return (
    <Q dir={dir} back={back} title={<Fresh on={d.kind ?? 'ask'}>{title}</Fresh>} sub={<Fresh on={d.kind ?? 'ask'}>{sub}</Fresh>} onSubmit={submit}>
      <div className="ch-ox-body">
        <label className="ch-ox-code" data-focus={focus ? '' : undefined} data-st={st}>
          <Input
            kind="code"
            ref={input}
            value={d.code}
            onChange={(e) => set(e.target.value)}
            onFocus={() => setFocus(true)}
            onBlur={() => setFocus(false)}
            aria-label="Team code"
            aria-describedby="ch-ox-code-foot"
            aria-invalid={st === 'error' ? true : undefined}
            autoComplete="one-time-code"
            // A pasted link is longer than a code: it is cut down to the code it carries, not to the box.
            maxLength={200}
          />
          <div className="ch-ox-slots" aria-hidden="true" style={{ ['--ch-ox-rest' as string]: String(n - 4) }}>
            {slots.map((i) =>
              i === 'dash' ? (
                <b key="dash" />
              ) : (
                <span
                  key={`${i}${chars[i] ?? ''}`}
                  className="ch-ox-slot"
                  style={{ ['--ch-ox-i' as string]: String(i) }}
                  data-filled={chars[i] ? '' : undefined}
                  data-cur={i === chars.length && st === 'idle' ? '' : undefined}
                >
                  {chars[i] ?? ''}
                </span>
              ),
            )}
          </div>
        </label>
        <div className="ch-ox-code__foot" id="ch-ox-code-foot" aria-live="polite">
          {st === 'checking' ? (
            <span key="checking" className="ch-ox-check ch-ox-in">
              <Spinner size="sm" />
              Checking your code…
            </span>
          ) : st === 'ok' ? (
            <span key="ok" className="ch-ox-check ch-ox-in" data-tone="ok">
              <Icon icon={CircleCheck} size={15} />
              Code matched
            </span>
          ) : st === 'error' ? (
            <span key="error" className="ch-ox-check ch-ox-in" data-tone="error">
              <Icon icon={CircleAlert} size={15} />
              That code didn’t match a team
            </span>
          ) : st === 'net' ? (
            <span key="warn" className="ch-ox-check ch-ox-in" data-tone="warn">
              <Icon icon={WifiOff} size={15} />
              We couldn’t check your code
            </span>
          ) : (
            <span className="ch-ox-hint">{d.code.length > 0 && d.code.length !== CODE_SLOTS ? 'Press Continue to check it.' : 'Paste it or type it. We check as you go.'}</span>
          )}
          {d.code && st !== 'checking' && (
            <button data-ctl="CTL-P015-064"
              type="button"
              className="ch-ox-link"
              onClick={() => {
                set('');
                input.current?.focus();
              }}
            >
              Clear
            </button>
          )}
        </div>
        {st === 'error' && (
          <div className="ch-ox-err">
            <AuthNotice tone="danger" code="CH-15110">
              {lookalikeHint(d.code) ? `${lookalikeHint(d.code)} ` : ''}
              Check it with your coach and try again. If they made a new code, use the newest one. Assistant coaches use the staff code from their head coach.
            </AuthNotice>
          </div>
        )}
        {st === 'net' && (
          <div className="ch-ox-err">
            <AuthNotice
              tone="warning"
              code="CH-15010"
              action={
                <Button data-ctl="CTL-P015-065" size="sm" onClick={() => void run(d.code, true)}>
                  Try again
                </Button>
              }
            >
              {AUTH_FAILURE_COPY.network}
            </AuthNotice>
          </div>
        )}
        {d.kind && (
          <div className="ch-ox-team">
            <Pass
              seal={staff ? <Icon icon={ClipboardList} size={22} /> : undefined}
              team={staff ? 'Coaching staff' : d.teamName ?? 'Your team'}
              fields={[['Joining as', staff ? 'Assistant coach' : 'Player']]}
            />
          </div>
        )}
      </div>
      {d.kind ? (
        <Act phone={phone} label={staff ? 'Join the staff' : 'Continue'} />
      ) : (
        <div className="ch-ox-act">
          <Button data-ctl="CTL-P015-066" type="submit" variant="primary" size="lg" rightIcon={ArrowRight} busy={st === 'checking'} disabled={!codeCanSubmit(d.code)}>
            Continue
          </Button>
          <button data-ctl="CTL-P015-067" type="button" className="ch-ox-link" onClick={() => next({ intent: 'request', code: '', kind: null, teamName: null }, 'rwho')}>
            I don’t have a code
          </button>
        </div>
      )}
    </Q>
  );
}

// ── Name ─────────────────────────────────────────────────────────────────────

export function Name({ d, up, next, path, back, dir, phone }: StepProps) {
  const [bad, setBad] = useState<'first' | 'last' | null>(null);
  const go = () => {
    if (!d.first.trim()) {
      setBad('first');
      return;
    }
    if (!d.last.trim()) {
      setBad('last');
      return;
    }
    next();
  };
  return (
    <Q dir={dir} back={back} eyebrow={<Who d={{ ...d, first: '', last: '' }} path={path} />} title="First, what should we call you?" sub="This is how you’ll appear on the roster and in messages." onSubmit={go}>
      <div className="ch-ox-body">
        <div className="ch-ox-names">
          <label className="ch-ox-big" data-invalid={bad === 'first' ? '' : undefined}>
            <span>First name</span>
            <Input
              kind="name"
              value={d.first}
              onChange={(e) => {
                up({ first: e.target.value.slice(0, 100) });
                setBad(null);
              }}
              placeholder="First"
              autoComplete="given-name"
              aria-invalid={bad === 'first' ? true : undefined}
              // eslint-disable-next-line jsx-a11y/no-autofocus -- the one question on this screen
              autoFocus={!phone}
            />
          </label>
          <label className="ch-ox-big" data-invalid={bad === 'last' ? '' : undefined}>
            <span>Last name</span>
            <Input
              kind="name"
              value={d.last}
              onChange={(e) => {
                up({ last: e.target.value.slice(0, 100) });
                setBad(null);
              }}
              placeholder="Last"
              autoComplete="family-name"
              aria-invalid={bad === 'last' ? true : undefined}
            />
          </label>
        </div>
        <div className="ch-ox-hello" aria-live="polite" data-error={bad ? '' : undefined}>
          {bad ? <span>Add your {bad} name to continue.</span> : d.first.trim() ? <span key={d.first.trim().length > 1 ? 'y' : 'n'}>Nice to meet you, {d.first.trim()}.</span> : null}
        </div>
      </div>
      <Act phone={phone} disabled={!d.first.trim() || !d.last.trim()} />
    </Q>
  );
}

// ── Graduation year ──────────────────────────────────────────────────────────

export function Grad({ d, up, next, path, back, dir, now }: StepProps) {
  const years = gradYears(now);
  return (
    <Q dir={dir} back={back} eyebrow={<Who d={d} path={path} />} title={`When do you graduate${d.first.trim() ? `, ${d.first.trim()}` : ''}?`} sub="Sets your class on the roster. Coaches use it for eligibility.">
      <div className="ch-ox-body">
        <div className="ch-ox-tiles" role="radiogroup" aria-label="Graduation year">
          {years.map((y) => (
            <button data-ctl="CTL-P015-068"
              key={y}
              type="button"
              role="radio"
              aria-checked={d.grad === y}
              className="ch-ox-tile"
              onClick={() => {
                haptic('select');
                // The tick, and the class on the card, show at once; the question moves on once they have been seen.
                up({ grad: y });
                setTimeout(() => next(), CHOICE_MS);
              }}
            >
              <b>{y}</b>
              <span>{classOf(y, now)}</span>
              <em className="ch-ox-tile__more">{yearsToGo(y, now)}</em>
              <Tick />
            </button>
          ))}
        </div>
      </div>
    </Q>
  );
}

// ── Account ──────────────────────────────────────────────────────────────────

export function Account({ d, hist, up, next, path, back, dir, phone, now, signInHref, leave }: StepProps) {
  const router = useRouter();
  const { createAccount } = useOnboardWrites();
  const [pw, setPw] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  // A second tap can land before React commits `busy`: the ref is read at once.
  const inFlight = useRef(false);
  const [err, setErr] = useState<AccountError | null>(null);
  const player = path === 'player';

  const submit = async () => {
    if (busy || inFlight.current || !d.kind) return;
    const email = d.email.trim();
    if (!EMAIL_RE.test(email)) {
      setErr({ field: 'email', message: email ? AUTH_FAILURE_COPY.email : 'Enter your email.' });
      focusField('ch-ox-email');
      return;
    }
    const p = passwordProblem(pw);
    if (p) {
      setErr({ field: 'pw', message: p });
      focusField('ch-ox-pw');
      return;
    }
    setErr(null);
    inFlight.current = true;
    setBusy(true);
    const r = await createAccount({ kind: d.kind, email, password: pw, first: d.first, last: d.last });
    if (!r.ok) {
      inFlight.current = false;
      setBusy(false);
      const e = accountErrorFor(r.error);
      setErr(e);
      haptic('error');
      if (e.field) focusField(e.field === 'email' ? 'ch-ox-email' : 'ch-ox-pw');
      return;
    }
    haptic('success');
    const made: Partial<Draft> = { accountMade: true, email };
    if (r.staffJoined) {
      next(made, 'staffdone');
      return;
    }
    // A player finishes on /golf/player, where these screens pick up at "Your game". Save first: the route is about to change.
    const d2 = { ...d, ...made };
    saveDraftNow({ d: d2, hist: [...hist, 'game'] });
    // The questions before the account are closed for good: their entries come off, and the next page takes sign-up's
    // place in the history (the sign-up page sends a signed-in visitor on anyway), so Back never returns to them.
    await leave();
    // The session cookies are new; refresh the router's cache before moving (as today's sign-up does).
    router.refresh();
    router.replace(r.redirectTo);
  };

  const rules = passwordRules(pw);
  const emailErr = err?.field === 'email' ? err.message : null;
  const pwErr = err?.field === 'pw' ? err.message : null;
  return (
    <Q dir={dir} back={back} hold={busy} eyebrow={<Who d={d} path={path} />} title={`Create your account${d.first.trim() ? `, ${d.first.trim()}` : ''}.`} sub="You’ll use this email and password to sign in." onSubmit={() => void submit()}>
      <div className="ch-ox-body">
        <div className="ch-ox-fields">
          <div className="ch-ox-field">
            <label htmlFor="ch-ox-email">Email</label>
            <div className="ch-ox-input" data-invalid={emailErr ? '' : undefined}>
              <Input
                kind="email"
                id="ch-ox-email"
                value={d.email}
                onChange={(e) => {
                  up({ email: e.target.value });
                  if (err?.field === 'email') setErr(null);
                }}
                placeholder="you@school.edu"
                aria-invalid={emailErr ? true : undefined}
                aria-describedby={emailErr ? 'ch-ox-email-e' : player ? undefined : 'ch-ox-email-h'}
                // eslint-disable-next-line jsx-a11y/no-autofocus -- the first field on this screen
                autoFocus={!phone}
              />
            </div>
            {emailErr ? (
              <span className="ch-ox-error" id="ch-ox-email-e">
                {emailErr}
              </span>
            ) : !player ? (
              <span className="ch-ox-help" id="ch-ox-email-h">
                Your school email helps your head coach find you.
              </span>
            ) : null}
          </div>
          <div className="ch-ox-field">
            <label htmlFor="ch-ox-pw">Password</label>
            <div className="ch-ox-input" data-invalid={pwErr ? '' : undefined}>
              <Input
                kind="new-password"
                id="ch-ox-pw"
                type={show ? 'text' : 'password'}
                value={pw}
                onChange={(e) => {
                  setPw(e.target.value);
                  if (err?.field === 'pw') setErr(null);
                }}
                aria-invalid={pwErr ? true : undefined}
                aria-describedby={pwErr ? 'ch-ox-pw-e ch-ox-pw-r' : 'ch-ox-pw-r'}
              />
              <Tooltip>
                <button data-ctl="CTL-P015-069" type="button" className="ch-ox-eye" aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show} onClick={() => setShow(!show)}>
                  <IconSwap on={show} off={Eye} onIcon={EyeOff} size={16} />
                </button>
              </Tooltip>
            </div>
            {pwErr && (
              <span className="ch-ox-error" id="ch-ox-pw-e">
                {pwErr}
              </span>
            )}
            <div className="ch-ox-meter" data-s={passwordScore(pw)} aria-hidden="true">
              <i />
              <i />
              <i />
              <i />
            </div>
            <ul className="ch-ox-rules" id="ch-ox-pw-r" aria-label="Password needs">
              {rules.map((r) => (
                <li key={r.label} data-ok={r.ok ? '' : undefined}>
                  <Icon icon={r.ok ? CircleCheck : Circle} size={13} />
                  {r.label}
                  <span className="ch-au-sr">{r.ok ? ', done' : ', not yet'}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
      {err?.signIn && (
        <div className="ch-ox-err">
          <AuthNotice
            tone="danger"
            code="CH-15011"
            action={
              <Button data-ctl="CTL-P015-070" size="sm" href={signInHref}>
                Go to sign in
              </Button>
            }
          >
            {err.notice ?? 'This email already has a GolfHelm account.'}
          </AuthNotice>
        </div>
      )}
      {err && !err.field && !err.signIn && (
        <div className="ch-ox-err">
          <AuthNotice
            tone="danger"
            code="CH-15012"
            action={
              err.recheckCode ? (
                <Button data-ctl="CTL-P015-071" size="sm" onClick={() => next({ kind: null, teamName: null }, 'code')}>
                  Check my code
                </Button>
              ) : undefined
            }
          >
            {err.message}
          </AuthNotice>
        </div>
      )}
      <Act phone={phone} label="Create account" busy={busy} busyLabel="Creating your account…" />
      <p className="ch-ox-legal">
        By creating an account you agree to the <Link data-ctl="CTL-P015-072" href="/terms">Terms of service</Link> and <Link data-ctl="CTL-P015-073" href="/privacy">Privacy policy</Link>.
        {player && d.grad != null && needsGuardianConsent(d.grad, now) ? ' If you’re under 18, a parent or guardian acknowledges and consents to the collection of information described in our privacy policy.' : ''}
      </p>
    </Q>
  );
}

// ── Your game ────────────────────────────────────────────────────────────────

const MARKS: Array<[number, string]> = [
  [-6, '+6'],
  [0, 'Scratch'],
  [10, '10'],
  [20, '20'],
  [36, '36'],
];

export function Game({ d, up, next, path, back, dir, phone }: StepProps) {
  const [stErr, setStErr] = useState<string | null>(null);
  // "I have one" opens the scale with its thumb at 8 and nothing chosen: only the player's own number is ever kept.
  const [open, setOpen] = useState(false);
  const unset = d.hcp == null;
  const none = unset && !open;
  const n = d.hcp ?? 8;
  const pct = ((n - HCP_MIN) / (HCP_MAX - HCP_MIN)) * 100;
  const set = (v: number) => up({ hcp: clampHcp(v) });
  // A stepper's change is a selection tick (MOTION-AND-VISUAL 3.10, D-70); a press at the end of the scale changes nothing and stays silent.
  const step = (by: number) => {
    if (clampHcp(n + by) !== n) haptic('select');
    set(n + by);
  };
  const go = () => {
    const p = hometownProblem(d.city, d.state);
    if (p) {
      setStErr(p);
      focusField('ch-ox-state');
      return;
    }
    next();
  };
  return (
    <Q dir={dir} back={back} eyebrow={<Who d={d} path={path} />} title="Tell us about your game." sub="Your coach sees this on your profile. You can change it anytime." onSubmit={go}>
      <div className="ch-ox-body">
        <div className="ch-ox-hcp">
          <div className="ch-ox-hcp__top">
            <span className="ch-ox-hcp__k" id="ch-ox-hcp-k">
              Handicap index
            </span>
            <button data-ctl="CTL-P015-074" type="button" className="ch-ox-link" onClick={() => {
                setOpen(none);
                if (!unset) up({ hcp: null });
              }}
            >
              {none ? 'I have one' : 'I don’t have one yet'}
            </button>
          </div>
          <div className="ch-ox-hcp__row">
            <span className="ch-ox-hcp__val" data-none={unset ? '' : undefined} data-plus={!unset && n < 0 ? '' : undefined} aria-live="polite">
              {/* No handicap: the dash is seen, "No handicap yet" is heard, so the live region never reads a dash (G3 finding 9). */}
              {unset ? <NoData label={none ? 'No handicap yet' : 'Not set yet'} /> : formatHcp(n)}
            </span>
            <span className="ch-ox-hcp__desc">{unset && open ? 'Set your number below.' : hcpWords(d.hcp)}</span>
            {!none && (
              <span className="ch-ox-steps ch-ox-in">
                <Tooltip>
                  <button data-ctl="CTL-P015-075" type="button" className="ch-ox-step" aria-label="Lower" onClick={() => step(-0.1)}>
                    <Icon icon={Minus} size={16} />
                  </button>
                </Tooltip>
                <Tooltip>
                  <button data-ctl="CTL-P015-076" type="button" className="ch-ox-step" aria-label="Higher" onClick={() => step(0.1)}>
                    <Icon icon={Plus} size={16} />
                  </button>
                </Tooltip>
              </span>
            )}
          </div>
          {!none && (
            <>
              <input
                data-ctl="CTL-P015-108"
                className="ch-ox-range ch-ox-in"
                type="range"
                min={HCP_MIN}
                max={HCP_MAX}
                step={0.1}
                value={n}
                style={{ ['--ch-ox-p' as string]: `${pct}%` }}
                onChange={(e) => set(Number(e.target.value))}
                // Pressing the thumb where it stands changes nothing, so the number it stands on is taken here.
                onClick={(e) => unset && set(Number(e.currentTarget.value))}
                aria-labelledby="ch-ox-hcp-k"
                aria-valuetext={unset ? 'Not set yet' : formatHcp(n)}
              />
              <div className="ch-ox-scale ch-ox-in" aria-hidden="true">
                {MARKS.map(([v, l]) => (
                  <span key={v} data-mark={v === 0 ? '' : undefined} style={{ left: `${((v - HCP_MIN) / (HCP_MAX - HCP_MIN)) * 100}%` }}>
                    {l}
                  </span>
                ))}
              </div>
            </>
          )}
        </div>
        <div>
          <div className="ch-ox-lbl">
            Hometown <span className="ch-ox-opt">· optional</span>
          </div>
          <div className="ch-ox-city">
            <div className="ch-ox-field">
              <label htmlFor="ch-ox-city">City</label>
              <div className="ch-ox-input">
                <Input kind="text" id="ch-ox-city" value={d.city} onChange={(e) => up({ city: cleanCity(e.target.value) })} placeholder="Austin" autoComplete="address-level2" />
              </div>
            </div>
            <div className="ch-ox-field ch-ox-state">
              <label htmlFor="ch-ox-state">State</label>
              <div className="ch-ox-input" data-invalid={stErr ? '' : undefined}>
                <Input
                  kind="text"
                  id="ch-ox-state"
                  value={d.state}
                  onChange={(e) => {
                    up({ state: cleanState(e.target.value) });
                    setStErr(null);
                  }}
                  maxLength={2}
                  autoCapitalize="characters"
                  autoComplete="address-level1"
                  pattern="[A-Za-z]{2}"
                  placeholder="TX"
                  aria-invalid={stErr ? true : undefined}
                  aria-describedby={stErr ? 'ch-ox-state-e' : undefined}
                />
              </div>
            </div>
          </div>
          {stErr && (
            <span className="ch-ox-error" id="ch-ox-state-e">
              {stErr}
            </span>
          )}
        </div>
      </div>
      <Act phone={phone} />
    </Q>
  );
}

// ── Photo, and finishing a player ────────────────────────────────────────────

export function Photo({ d, up, next, path, back, dir, phone, now }: StepProps) {
  const { uploadPhoto, finishPlayer } = useOnboardWrites();
  const file = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const [err, setErr] = useState<string | null>(null);

  // Bumped when they go on without the photo, so one that lands late is not added behind them.
  const pick = useRef(0);

  const take = async (f: File | undefined) => {
    // Not while the profile is saving: the card would show a photo the profile does not have.
    if (!f || uploading || inFlight.current) return;
    const p = photoProblem(f);
    if (p) {
      setErr(p);
      haptic('error');
      return;
    }
    setErr(null);
    setUploading(true);
    const mine = ++pick.current;
    const r = await uploadPhoto(f);
    if (mine !== pick.current) return;
    setUploading(false);
    if (!r.ok) {
      setErr(r.error);
      haptic('error');
      return;
    }
    up({ photoUrl: r.url });
    haptic('success');
  };

  /** Goes on without the photo that is uploading: the one they had stays, or none. */
  const drop = () => {
    pick.current++;
    setUploading(false);
  };

  const finish = async (skip = false) => {
    if (busy || inFlight.current || (uploading && !skip)) return;
    if (skip) drop();
    // A name is the one answer the profile cannot be saved without: ask for it here rather than fail at the end.
    if (!d.first.trim() || !d.last.trim()) {
      next({}, 'name');
      return;
    }
    inFlight.current = true;
    setBusy(true);
    setErr(null);
    const r = await finishPlayer({ first: d.first, last: d.last, grad: d.grad, hcp: d.hcp, city: d.city, state: d.state, avatarUrl: d.photoUrl }, d.code || null);
    if (!r.ok) {
      inFlight.current = false;
      setBusy(false);
      setErr(r.error);
      haptic('error');
      return;
    }
    haptic('success');
    next({ joinedTeam: r.joinedTeam, joinError: r.joinError ?? null }, 'done');
  };

  const name = `${d.first} ${d.last}`.trim() || 'You';
  const meta = [d.grad ? classOf(d.grad, now) : null, d.hcp != null ? `${formatHcp(d.hcp)} index` : null, [d.city.trim(), d.state].filter(Boolean).join(', ') || null].filter(Boolean).join(' · ') || 'Player';
  return (
    <Q dir={dir} back={back} hold={busy || uploading} eyebrow={<Who d={d} path={path} />} title="Put a face to the name." sub="Teammates see this on the roster and in messages." onSubmit={() => void finish()}>
      <div className="ch-ox-body">
        <div className="ch-ox-photo">
          <button data-ctl="CTL-P015-077"
            type="button"
            className="ch-ox-drop"
            data-over={over ? '' : undefined}
            onClick={() => file.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setOver(false);
              void take(e.dataTransfer.files[0]);
            }}
            // With no photo the visible words are its name, so Voice Control's "Tap Tap to choose" finds it (axe
            // label-content-name-mismatch, WebKit, 2026-11-29); a chosen photo shows no words, so it is named.
            aria-label={d.photoUrl ? 'Replace photo' : undefined}
            aria-busy={uploading || undefined}
            disabled={busy}
          >
            <span className="ch-ox-drop__in">
              {d.photoUrl ? (
                <img src={d.photoUrl} alt="" />
              ) : uploading ? null : (
                <span className="ch-ox-drop__ph">
                  <Icon icon={ImagePlus} size={26} />
                  {over ? (
                    'Drop it here'
                  ) : phone ? (
                    'Tap to choose'
                  ) : (
                    <>
                      Drop a photo
                      <br />
                      or click to choose
                    </>
                  )}
                </span>
              )}
              {uploading && (
                <span className="ch-ox-drop__busy">
                  <Spinner size="sm" />
                  {!d.photoUrl && <span aria-hidden="true">Uploading…</span>}
                  <span className="ch-au-sr">Uploading your photo</span>
                </span>
              )}
            </span>
            <span className="ch-ox-drop__cam" aria-hidden="true">
              <Icon icon={Camera} size={16} />
            </span>
          </button>
          <input
            ref={file}
            type="file"
            accept="image/jpeg,image/png,image/gif,image/webp"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              // Emptied, so the same photo can be chosen again after a failure or Remove.
              e.target.value = '';
              void take(f);
            }}
          />
          <div className="ch-ox-preview">
            <span className="ch-ox-preview__k">How you’ll look on the roster</span>
            <div className="ch-ox-prow">
              {d.photoUrl ? (
                <img className="ch-ox-av ch-ox-in" src={d.photoUrl} alt="" />
              ) : (
                <Avatar name={name} size="lg" />
              )}
              <span style={{ minWidth: 0 }}>
                <b>{name}</b>
                <em>{meta}</em>
              </span>
              <span className="ch-ox-prow__n">{d.hcp != null ? formatHcp(d.hcp) : '—'}</span>
            </div>
          </div>
        </div>
      </div>
      {err && (
        <div className="ch-ox-err">
          <AuthNotice tone="danger" code="CH-15013">
            {err}
          </AuthNotice>
        </div>
      )}
      <Act phone={phone} label="Finish setup" busy={busy} busyLabel="Finishing…" icon={Check} disabled={uploading}>
        {(!d.photoUrl || uploading) && !busy && (
          <button data-ctl="CTL-P015-078" type="button" className="ch-ox-link" onClick={() => (d.photoUrl ? drop() : void finish(true))}>
            {d.photoUrl ? 'Keep this photo' : 'Skip for now'}
          </button>
        )}
      </Act>
    </Q>
  );
}

// ── Finished ─────────────────────────────────────────────────────────────────

export type NextStep = [typeof Flag, string, string, string];

const NEXT_STEPS: NextStep[] = [
  [Flag, 'New round', 'Scores feed your stats and CoachHelm', '/golf/dashboard/rounds/new'],
  [BookOpen, 'Add your class schedule', 'Flags travel conflicts early', '/golf/dashboard/classes'],
];
const NOTIFY_STEP: NextStep = [Bell, 'Turn on notifications', 'Pairings, tee times and team messages', '/golf/dashboard/settings?section=notifications'];

const neverChanges = () => () => {};

/** The first next step in a browser: the app, which is where notifications come. A code for a computer, the store for an iPhone. */
function GetTheApp({ place }: { place: 'iphone' | 'computer' }) {
  const words = (sub: string) => (
    <>
      <span className="ch-ox-list__ic">
        <Icon icon={Smartphone} size={15} />
      </span>
      <span className="ch-ox-nextstep__t">
        <b>Get GolfHelm on your iPhone</b>
        <em>{sub}</em>
      </span>
    </>
  );
  if (place === 'iphone') {
    return (
      <li>
        <a data-ctl="CTL-P015-100" className="ch-ox-nextstep" href={APP_STORE_URL}>
          {words('In the App Store as Helm Sports Labs')}
          <Icon icon={ArrowUpRight} size={15} />
        </a>
      </li>
    );
  }
  return (
    <li className="ch-ox-getapp">
      {words('Scan with your phone’s camera. In the App Store as Helm Sports Labs.')}
      <svg className="ch-ox-getapp__code" viewBox={`0 0 ${APP_STORE_CODE.size} ${APP_STORE_CODE.size}`} role="img" aria-label="Code that opens the app in the App Store" shapeRendering="crispEdges">
        <path d={APP_STORE_CODE.path} />
      </svg>
    </li>
  );
}

/**
 * Words that differ in the iOS app, where joining by team code is web only (owner, 2026-12-14; App Store readiness,
 * 2026-12-16). Known on a client render (useNativeShell): the app's words alone. During hydration React cannot know, so
 * both are drawn and auth.css shows the one for where it is from `data-ch-native`, stamped before first paint (SkyScript).
 */
function AppWords({ native, web, app }: { native: boolean; web: string; app: string }) {
  if (native || web === app) return <>{app}</>;
  return (
    <>
      <span data-ch-web-only="">{web}</span>
      <span data-ch-app-only="">{app}</span>
    </>
  );
}

type Ask = ReturnType<typeof useAskToJoin>;

/** The app's team code on the last step: one ask to the coach, whose answer keeps what was typed. */
function useAskToJoin() {
  const { askToJoin } = useOnboardWrites();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const send = async () => {
    if (busy || sent || !codeCanSubmit(code)) return;
    setError(null);
    setBusy(true);
    const r = await askToJoin(code);
    setBusy(false);
    haptic(r.ok ? 'success' : 'error');
    if (r.ok) setSent(true);
    else setError(r.error);
  };
  return {
    code,
    busy,
    sent,
    error,
    send: () => void send(),
    type: (v: string) => {
      setCode(codeFromEntry(v));
      setError(null);
    },
  };
}

function AskToJoin({ ask }: { ask: Ask }) {
  if (ask.sent) {
    return (
      <div className="ch-ox-body ch-ox-in">
        <AuthNotice tone="positive" code="CH-15122">
          Request sent. You’ll be on the roster when your coach approves it.
        </AuthNotice>
      </div>
    );
  }
  return (
    <>
      <div className="ch-ox-body">
        <div className="ch-ox-fields">
          <Field id="ch-ox-ask" label="Team code">
            {/* A pasted invite link is longer than a code: it is cut down to the code it carries. */}
            <Input
              kind="code"
              id="ch-ox-ask"
              value={ask.code}
              onChange={(e) => ask.type(e.target.value)}
              readOnly={ask.busy}
              maxLength={200}
              aria-invalid={ask.error ? true : undefined}
              aria-describedby={ask.error ? 'ch-ox-ask-e' : undefined}
            />
          </Field>
        </div>
      </div>
      {ask.error && (
        <div className="ch-ox-err">
          <AuthNotice tone="danger" id="ch-ox-ask-e" code="CH-15123">
            {ask.error}
          </AuthNotice>
        </div>
      )}
    </>
  );
}

function AskButton({ ask }: { ask: Ask }) {
  return (
    <Button data-ctl="CTL-P015-101" type="submit" variant="primary" size="lg" rightIcon={Send} busy={ask.busy} disabled={!codeCanSubmit(ask.code)}>
      {ask.busy ? 'Sending…' : 'Ask to join'}
    </Button>
  );
}

/** One way on from the last step: an icon, what it is, and why. */
export function NextRow({ step: [ic, title, why, href], finish }: { step: NextStep; finish: (href: string) => void }) {
  return (
    <li>
      <button data-ctl="CTL-P015-085" type="button" className="ch-ox-nextstep" onClick={() => finish(href)}>
        <span className="ch-ox-list__ic">
          <Icon icon={ic} size={15} />
        </span>
        <span className="ch-ox-nextstep__t">
          <b>{title}</b>
          <em>{why}</em>
        </span>
        <Icon icon={ChevronRight} size={15} />
      </button>
    </li>
  );
}

/** The new team's next event, asked for once they are on it. Its place is held while it loads, and goes only if no team could be told. */
function FirstUp({ finish }: { finish: (href: string) => void }) {
  const { firstUp } = useOnboardWrites();
  const [next, setNext] = useState<Awaited<ReturnType<typeof firstUp>> | 'loading'>('loading');
  useEffect(() => {
    let live = true;
    firstUp()
      .then((n) => live && setNext(n))
      .catch(() => live && setNext({ status: 'failed' }));
    return () => {
      live = false;
    };
  }, [firstUp]);
  if (next === null) return null;
  return <div className="ch-ox-first">{next === 'loading' ? <span className="ch-au-wg" data-shape="" data-feature="" aria-hidden="true" /> : <NextUp next={next} role="player" go={finish} />}</div>;
}

const STAFF_STEPS: NextStep[] = [
  [Users, 'Meet the roster', 'Every player, with their form and class', '/golf/dashboard/roster'],
  [CalendarDays, 'See what’s coming up', 'Practices, qualifiers and travel', '/golf/dashboard/calendar'],
];

export function Done({ d, finish, dir }: StepProps) {
  const router = useRouter();
  useEffect(() => {
    router.prefetch('/golf/dashboard');
  }, [router]);
  const first = d.first.trim() || 'there';
  const reason = joinReason(d.joinError);
  // The web's join page is not in the app (the proxy sends /golf/join to sign in), so there the code box is on this step.
  const native = useNativeShell();
  const ask = useAskToJoin();
  // Notifications are offered where they can come: the app, or a phone with no App Store whose browser has them.
  const place = useAppPlace();
  const pushes = useSyncExternalStore(neverChanges, () => 'PushManager' in window, () => false);
  const canNotify = place === 'app' || (place === 'other' && pushes);
  const steps = canNotify ? [...NEXT_STEPS, NOTIFY_STEP] : NEXT_STEPS;
  if (d.joinedTeam === false) {
    return (
      <Q
        dir={dir}
        eyebrow={
          <>
            <Icon icon={CircleAlert} size={15} />
            Almost there
          </>
        }
        title={`Your profile is saved, ${first}.`}
        sub={<AppWords native={native} web={reason.sub} app={reason.appSub} />}
        hold={ask.busy}
        onSubmit={native && !reason.onAnotherTeam ? ask.send : undefined}
      >
        {native && !reason.onAnotherTeam && <AskToJoin ask={ask} />}
        <div className="ch-ox-act">
          {reason.onAnotherTeam ? (
            <>
              <Button data-ctl="CTL-P015-079" variant="primary" size="lg" rightIcon={ArrowRight} onClick={() => finish('/golf/dashboard')}>
                Go to your dashboard
              </Button>
            </>
          ) : (
            <>
              {!native && (
                <Button data-ctl="CTL-P015-080" data={{ 'data-ch-web-only': '' }} variant="primary" size="lg" rightIcon={ArrowRight} href="/golf/join" replace>
                  Enter a team code
                </Button>
              )}
              {native && !ask.sent && <AskButton data-ctl="CTL-P015-102" ask={ask} />}
              <Button data-ctl="CTL-P015-081" variant={native && ask.sent ? 'primary' : 'ghost'} size="lg" rightIcon={native && ask.sent ? ArrowRight : undefined} onClick={() => finish('/golf/dashboard')}>
                Go to your dashboard
              </Button>
            </>
          )}
        </div>
      </Q>
    );
  }
  if (!d.code) {
    // Finished with no team code at all (signed in on a phone that never saw one): never a dead end. On the web the code
    // page is one tap away; in the app the box is right here.
    return (
      <Q
        dir={dir}
        eyebrow={
          <>
            <Icon icon={CircleCheck} size={15} />
            Welcome to GolfHelm
          </>
        }
        title={`You’re all set, ${first}.`}
        sub={
          <>
            You’re not on a team yet. <AppWords native={native} web="When your coach sends you a team code, enter it to join the roster." app={APP_JOIN_LINE} />
          </>
        }
        hold={ask.busy}
        onSubmit={native ? ask.send : undefined}
      >
        {native && <AskToJoin ask={ask} />}
        <div className="ch-ox-act">
          {!native && (
            <Button data-ctl="CTL-P015-082" data={{ 'data-ch-web-only': '' }} variant="primary" size="lg" rightIcon={ArrowRight} href="/golf/join" replace>
              Enter a team code
            </Button>
          )}
          {native && !ask.sent && <AskButton data-ctl="CTL-P015-103" ask={ask} />}
          <Button data-ctl="CTL-P015-083" variant={native && ask.sent ? 'primary' : 'ghost'} size="lg" rightIcon={native && ask.sent ? ArrowRight : undefined} onClick={() => finish('/golf/dashboard')}>
            Go to your dashboard
          </Button>
        </div>
      </Q>
    );
  }
  return (
    <Q
      dir={dir}
      eyebrow={
        <>
          <Icon icon={CircleCheck} size={15} />
          {d.teamName ? `Welcome to ${d.teamName}` : 'Welcome to GolfHelm'}
        </>
      }
      title={d.joinedTeam ? `You’re on the roster, ${first}.` : `You’re all set, ${first}.`}
      sub="Your member card is ready."
    >
      <div className="ch-ox-act">
        <Button data-ctl="CTL-P015-084" variant="primary" size="lg" rightIcon={ArrowRight} onClick={() => finish('/golf/dashboard')}>
          Go to your dashboard
        </Button>
      </div>
      {d.joinedTeam && <FirstUp finish={finish} />}
      <ul className="ch-ox-list" aria-label="Next steps">
        {(place === 'iphone' || place === 'computer') && <GetTheApp place={place} />}
        {steps.map((step) => (
          <NextRow key={step[1]} step={step} finish={finish} />
        ))}
      </ul>
    </Q>
  );
}

export function StaffDone({ d, finish, dir }: StepProps) {
  const router = useRouter();
  useEffect(() => {
    router.prefetch('/golf/dashboard');
  }, [router]);
  const last = d.last.trim();
  return (
    <Q
      dir={dir}
      eyebrow={
        <>
          <Icon icon={CircleCheck} size={15} />
          Staff access granted
        </>
      }
      title={last ? `You’re on staff, Coach ${last}.` : 'You’re on staff.'}
      sub="Your head coach added you as an assistant coach. The roster, calendar and stats are ready for you."
    >
      <div className="ch-ox-act">
        <Button data-ctl="CTL-P015-086" variant="primary" size="lg" rightIcon={ArrowRight} onClick={() => finish('/golf/dashboard')}>
          Go to your dashboard
        </Button>
      </div>
      <ul className="ch-ox-list" aria-label="Next steps">
        {STAFF_STEPS.map((step) => (
          <NextRow key={step[1]} step={step} finish={finish} />
        ))}
      </ul>
    </Q>
  );
}

// ── Request access ───────────────────────────────────────────────────────────

const WHO: Array<[RequestWho, typeof Flag, string, string]> = [
  ['coach', ClipboardList, 'Coach', 'Bring your program onto GolfHelm.'],
  ['ad', Landmark, 'Athletic director', 'Set up golf, or several teams, for your department.'],
  ['player', Flag, 'Player', 'Your coach isn’t on GolfHelm yet. We’ll reach out to them.'],
];

export function RWho({ d, up, next, back, dir }: StepProps) {
  return (
    <Q dir={dir} back={back} eyebrow="Request access" title="Who are we setting up?" sub="We set up every program by hand, so tell us a little about you first.">
      <div className="ch-ox-body">
        <div className="ch-ox-choice" data-n="3" role="radiogroup" aria-label="I am a">
          {WHO.map(([v, ic, t, s]) => (
            <button data-ctl="CTL-P015-087"
              key={v}
              type="button"
              role="radio"
              aria-checked={d.req.who === v}
              className="ch-ox-card"
              onClick={() => {
                haptic('select');
                up({ req: { ...d.req, who: v } });
                setTimeout(() => next(), CHOICE_MS);
              }}
            >
              <span className="ch-ox-art">
                <Icon icon={ic} size={24} />
              </span>
              <div>
                <b>{t}</b>
                <p>{s}</p>
              </div>
              <Tick />
            </button>
          ))}
        </div>
      </div>
    </Q>
  );
}

export function Field({ id, label, optional, error, help, children }: { id: string; label: string; optional?: boolean; error?: string | null; help?: string; children: ReactNode }) {
  return (
    <div className="ch-ox-field">
      <label htmlFor={id}>
        {label}
        {optional && <span className="ch-ox-opt"> · optional</span>}
      </label>
      <div className="ch-ox-input" data-invalid={error ? '' : undefined}>
        {children}
      </div>
      {error ? (
        <span className="ch-ox-error" id={`${id}-e`}>
          {error}
        </span>
      ) : help ? (
        <span className="ch-ox-help">{help}</span>
      ) : null}
    </div>
  );
}

export function RDetails({ d, up, next, back, dir, phone }: StepProps) {
  const { sendRequest } = useOnboardWrites();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<{ field: string | null; message: string } | null>(null);
  const r = d.req;
  const set = (patch: Partial<typeof r>) => {
    up({ req: { ...r, ...patch } });
    if (err?.field && err.field in patch) setErr(null);
  };
  const submit = async () => {
    if (busy) return;
    const p = requestProblem(r);
    if (p) {
      setErr(p);
      focusField(`ch-ox-r${p.field}`);
      return;
    }
    setErr(null);
    setBusy(true);
    const res = await sendRequest(r);
    setBusy(false);
    if (!res.ok) {
      setErr({ field: null, message: res.error });
      haptic('error');
      return;
    }
    haptic('success');
    next();
  };
  const P = r.who === 'player';
  const A = r.who === 'ad';
  const fe = (f: string) => (err?.field === f ? err.message : null);
  const inv = (f: string) => (err?.field === f ? { 'aria-invalid': true as const, 'aria-describedby': `ch-ox-r${f}-e` } : {});
  return (
    <Q
      dir={dir}
      back={back}
      hold={busy}
      eyebrow={
        <>
          <Icon icon={P ? Flag : A ? Landmark : ClipboardList} size={14} />
          {r.who ? REQUEST_TITLE[r.who] : 'Request access'}
        </>
      }
      title={P ? 'Tell us about you and your coach.' : A ? 'Tell us about your department.' : 'Tell us about your program.'}
      sub="We’ll reply by email with next steps."
      onSubmit={() => void submit()}
    >
      <div className="ch-ox-body">
        <div className="ch-ox-fields">
          <div className="ch-ox-2">
            <Field id="ch-ox-rfirst" label="First name" error={fe('first')}>
              <Input kind="name" id="ch-ox-rfirst" value={r.first} onChange={(e) => set({ first: e.target.value.slice(0, 60) })} autoComplete="given-name" {...inv('first')} />
            </Field>
            <Field id="ch-ox-rlast" label="Last name" error={fe('last')}>
              <Input kind="name" id="ch-ox-rlast" value={r.last} onChange={(e) => set({ last: e.target.value.slice(0, 60) })} autoComplete="family-name" {...inv('last')} />
            </Field>
          </div>
          <Field id="ch-ox-rschool" label={A ? 'School or athletic department' : 'School or program'} error={fe('school')}>
            <Input kind="text" id="ch-ox-rschool" value={r.school} onChange={(e) => set({ school: e.target.value.slice(0, 160) })} autoComplete="organization" {...inv('school')} />
          </Field>
          {P && (
            <Field id="ch-ox-rcoach" label="Your coach’s name" optional>
              <Input kind="name" id="ch-ox-rcoach" value={r.coach} onChange={(e) => set({ coach: e.target.value.slice(0, 120) })} />
            </Field>
          )}
          <Field id="ch-ox-remail" label="Email" error={fe('email')} help={P ? undefined : 'Your school email helps us verify you faster.'}>
            <Input
              kind="email"
              id="ch-ox-remail"
              value={r.email}
              onChange={(e) => set({ email: e.target.value })}
              placeholder="you@school.edu"
              {...inv('email')}
            />
          </Field>
          <Field id="ch-ox-rnote" label="Anything we should know?" optional>
            <Textarea kind="notes" id="ch-ox-rnote" rows={3} value={r.note} onChange={(e) => set({ note: e.target.value.slice(0, 1500) })} placeholder={A ? 'Which sports, and how many teams' : 'Roster size, season start, or what you’d use first'} />
          </Field>
        </div>
      </div>
      {err && !err.field && (
        <div className="ch-ox-err">
          <AuthNotice tone="danger" code="CH-15014">
            {err.message}
          </AuthNotice>
        </div>
      )}
      <Act phone={phone} label="Send request" busy={busy} busyLabel="Sending…" icon={Send} />
    </Q>
  );
}

export function Sent({ d, dir }: StepProps) {
  const r = d.req;
  return (
    <Q
      dir={dir}
      eyebrow={
        <>
          <Icon icon={CircleCheck} size={15} />
          Request received
        </>
      }
      title={`Thanks, ${r.first.trim() || 'there'}. We’ve got it.`}
      sub={
        <>
          We’ll email <b>{r.email.trim() || 'you'}</b> when your access is ready.
        </>
      }
    >
      <div className="ch-ox-sum">
        {(
          [
            ['Name', `${r.first} ${r.last}`.trim()],
            ['Title', r.who ? REQUEST_TITLE[r.who] : ''],
            ['Program', r.school.trim()],
            ['Email', r.email.trim()],
          ] as const
        ).map(([k, v]) => (
          <div key={k}>
            <span>{k}</span>
            {v || '—'}
          </div>
        ))}
      </div>
      {/* What happens now, in the words the questions used: nothing here is dated but what has happened. */}
      <ol className="ch-au-steps" aria-label="Your request">
        <li data-state="done">
          <span className="ch-au-steps__mark" aria-hidden="true">
            <Icon icon={Check} size={14} />
          </span>
          <div>
            <b>Your request is in</b>
            <span>Today</span>
          </div>
        </li>
        <li data-state="now" aria-current="step">
          <span className="ch-au-steps__mark" aria-hidden="true" />
          <div>
            <b>{r.who === 'player' ? 'We reach out to your coach' : 'We set your program up by hand'}</b>
            <span>Nothing else is needed from you</span>
          </div>
        </li>
        <li data-state="next">
          <span className="ch-au-steps__mark" aria-hidden="true" />
          <div>
            <b>We email you</b>
            <span>When your access is ready</span>
          </div>
        </li>
      </ol>
      <div className="ch-ox-act">
        <Button data-ctl="CTL-P015-088" size="lg" href="/golf/login" replace>
          Back to sign in
        </Button>
      </div>
    </Q>
  );
}

/** Sign up's and the new player's questions; a new coach's are in CoachSteps, and `steps-map.ts` joins them. */
export const PLAYER_STEPS: Record<Exclude<OnboardStep, 'cprogram' | 'cprofile' | 'cdone'>, (p: StepProps) => ReactNode> = {
  intro: Intro,
  code: Code,
  name: Name,
  grad: Grad,
  account: Account,
  game: Game,
  photo: Photo,
  done: Done,
  staffdone: StaffDone,
  rwho: RWho,
  rdetails: RDetails,
  sent: Sent,
};
