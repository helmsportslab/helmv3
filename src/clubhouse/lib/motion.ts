import type { Transition } from 'motion/react';

/**
 * Clubhouse motion: the whole vocabulary (MOTION-AND-VISUAL 3.2; production audit 2026-11-15, S3), mirrored from
 * styles/tokens.css. Three things move: the page, the overlay and the control under the finger. Content never moves on
 * its own, first paint is still and nothing overshoots. In the app the working dots are the one loop; the signed-out auth
 * course and onboarding keep their own loops, held by the motion ratchet (config/clubhouse/motion-ratchet.json).
 *   Durations (CH_DUR in seconds for motion/react, CH_DUR_MS in ms for WAAPI and timers): press 110 (press down, a menu
 *   out), quick 180 (fades, a menu in, crossfades, Reduce Motion), base 260 (the pill, the thumb, a toast in, a list
 *   insert, a FLIP), release 280 (a press let go, a sheet out, a digit rolling), marks 360 (chart marks gliding,
 *   first-view bars, a goal ring filling, a drawn tick), reveal 520 (a push, a sheet in).
 *   Two named beats sit off the scale (motion audit 2026-12-03, decisions 1 and 7): a tap-Back pop, 0.6 of the push
 *   (CH_POP_BACK_MS, 312), and the command palette opening (CH_PALETTE_MS, 100).
 *   Two curves: the iOS curve (.32,.72,0,1) for everything that travels (CH_EASE_IOS), ease-out (.22,1,.36,1) for a press
 *   going down and things leaving (CH_EASE_OUT). The overshooting (.34,1.3,.64,1) is gone (MOT-08), and so is the
 *   desktop crossfade's ease-in (motion audit 2026-12-03, F4).
 *   Springs: five CH_SPRINGS kinds, all bounce 0; a released gesture finishes on `gesture` (CH_SPRING's physics), seeded
 *   with the finger's speed. A WAAPI or CSS copy of a spring comes from chSpringCurve, which on an engine that does not
 *   run `linear()` on the compositor settles on the iOS curve instead (chLinearAccelerated, B1).
 *   Loading (CH_BUSY): nothing for 150 ms, then a static skeleton held at least 300 ms (lib/use-busy.ts).
 * Banned: count-ups, routine staggers and first-paint motion. A chart's figures changing (a new window) glide its marks
 * to their new places over the marks beat (useGlide, lib/motion-glide.ts). A named hero figure may roll its changed
 * digits after mount (ui/DigitRoll.tsx, the release beat); every other figure takes the new value at once.
 */
/** A press going down and things leaving (--ch-ease-out). */
export const CH_EASE_OUT = [0.22, 1, 0.36, 1] as const;
/** Retiring: CH_EASE_OUT under its old name. Still imported by a handful of callers; new code names CH_EASE_OUT. */
export const CH_EASE = CH_EASE_OUT;
/** Retiring (3.2): the in-out curve. New code travels on CH_EASE_IOS or leaves on CH_EASE_OUT. */
export const CH_EASE_IO = [0.65, 0, 0.35, 1] as const;
/** A chart's marks gliding to a changed value, and a bar chart's first-view growth, in ms (--ch-dur-marks). */
export const CH_MARKS_MS = 360;

export const CH_DUR = {
  press: 0.11,
  quick: 0.18,
  base: 0.26,
  release: 0.28,
  marks: 0.36,
  reveal: 0.52,
} as const;
/** CH_DUR in milliseconds, the tokens' own unit, for WAAPI and timers. */
export const CH_DUR_MS = {
  press: 110,
  quick: 180,
  base: 260,
  release: 280,
  marks: 360,
  reveal: 520,
} as const;

/**
 * A tapped Back's pop (motion audit 2026-12-03, decision 7; Article IX, exits shorter than entrances): 0.6 of the push,
 * on the iOS curve (--ch-dur-pop-back). A released back swipe keeps its own timing (what is left of 520 ms).
 */
export const CH_POP_BACK_MS = Math.round(CH_DUR_MS.reveal * 0.6);
/**
 * The command palette opening (motion audit 2026-12-03, decision 1): at most 100 ms, opacity and scale 0.98 to 1 only,
 * no content motion; it closes over the press beat (--ch-dur-palette).
 */
export const CH_PALETTE_MS = 100;

/** CH_SPRINGS.gesture's physics (3.2): mass 1, stiffness 157.9, damping 25.13, exactly critically damped (WWDC23's 0.5 s, bounce 0). */
export const CH_SPRING = { mass: 1, stiffness: 157.9, damping: 25.13 } as const;
/** How far past its stop a dragged surface follows the finger (UIKit's rubber band coefficient). */
export const CH_RUBBER_BAND = 0.55;
/** The back swipe (S4.2): starts within `edge` px of the left edge, commits past `commitProgress` of the width or above `commitVelocity` px/ms. */
export const CH_SWIPE = { edge: 20, commitProgress: 0.5, commitVelocity: 0.7 } as const;
/** A sheet dragged down (3.4): dismisses past `commitFraction` of its height or above `commitVelocity` px/ms. */
export const CH_SHEET = { commitFraction: 0.25, commitVelocity: 0.4 } as const;
/** Loading (3.9), in ms: draw nothing new for `delay`; once a skeleton shows, hold it at least `min`. */
export const CH_BUSY = { delay: 150, min: 300 } as const;

/** Wheel easing on the desktop canvas (smooth-scroll.ts): how long a wheel step glides. Scrolling, not UI motion, so it
 *  sits outside CH_DUR; reduced motion and Animations off turn it off entirely. */
export const CH_SCROLL_DUR = 0.85;

/** Settings > Animations off, as ThemeScript marks it on <html> before hydration. */
const animationsOff = () => typeof document !== 'undefined' && document.documentElement.dataset.motion === 'off';

/** Reduced is the 180ms fade, never a jump (MOT-22); with Animations off it is instant. Callers drop their transforms. */
export function chTween(duration: keyof typeof CH_DUR = 'base', reduced = false): Transition {
  if (reduced) return { duration: animationsOff() ? 0 : CH_DUR.quick, ease: CH_EASE };
  return { duration: CH_DUR[duration], ease: CH_EASE };
}

/**
 * The Reduce Motion fade (owner decision 2, 2026-10-24, OQ-15): under the OS setting a page or a sheet fades in opacity
 * over the quick beat (180ms) instead of sliding or scaling, as iOS does; with Animations off (`'off'`) it is instant.
 * Opacity only: the caller drops every transform.
 */
export function chFade(mode: 'full' | 'fade' | 'off'): Transition {
  return { duration: mode === 'off' ? 0 : CH_DUR.quick, ease: CH_EASE };
}
/** The same fade in milliseconds, for WAAPI and a view transition (--ch-dur-vt-fade in tokens.css). */
export const CH_FADE_MS = CH_DUR.quick * 1000;

/**
 * Springs (D-64 extension, 2026-10-08; a lead decision under the owner's full-auto brief, for the owner to confirm).
 * Apple's perceptual model (WWDC23, "Animate with springs"): a visual duration and a bounce. The durations are D-64's,
 * so the doctrine's numbers hold, and the bounce stays between 0 and 0.1 (Masters restraint: an arrival settles, it
 * never wobbles; 0.1 overshoots by about 0.15%, under a pixel on anything Clubhouse moves). Given as stiffness and
 * damping (chSpring), a framer spring keeps its velocity when its target changes; a thrown sheet or toast and the nav
 * plate carry their speed through the sampled curve (chSpringCurve, sheet-drag's chThrownExit).
 *   smooth  anchored parts, which never pass their mark from rest: sheets, pushed screens, the nav plate.
 *   settle  a free part arriving: the segmented pill, a swap's incoming copy.
 *   reveal  a layer that comes over the whole screen and should glide, not snap: the phone notification drop
 *           (owner 2026-10-12, "ultra smooth"). D-64's reveal duration, no bounce. It leaves on smooth.
 */
const CH_SPRING_BASE = { visualDuration: CH_DUR.base, bounce: 0 } as const;
export const CH_SPRINGS = {
  smooth: CH_SPRING_BASE,
  /**
   * Bounce 0 on every tap-opened surface (production audit 2026-11-15, S3.1, MOT-08): settle (a free part arriving: the
   * reaction bar, a held bubble, a menu, the jump key, the Ask island) is the smooth spring.
   */
  settle: CH_SPRING_BASE,
  /**
   * Retiring (3.12): the smooth spring under its old name. No caller is left (the toast moved to smooth); it stays
   * until motion-physics.test.tsx stops listing it. lift, launch and send are gone: a sent message is an insert (3.5),
   * the base beat on the iOS curve (ui/ListPresence), and every held or popped surface settles.
   */
  pop: CH_SPRING_BASE,
  reveal: { visualDuration: CH_DUR.reveal, bounce: 0 },
  /**
   * CH_SPRING, the one spring a released gesture finishes on (production audit 2026-11-15, S3.1, S4.2): Apple's 0.5 s
   * with no bounce, seeded with the finger's speed. framer reads a visual duration as 1.2 times shorter than Apple's,
   * so 0.5 s is written as 0.5 / 1.2 (stiffness (2π / 0.5)² = 157.9, damping 2√157.9 = 25.13). The back swipe's commit
   * and its spring home ride it.
   */
  gesture: { visualDuration: 0.5 / 1.2, bounce: 0 },
} as const;
/**
 * The iOS curve (--ch-ease-ios; audit spec S3.1, 15 Nov 2026): UIKit's own page push, sheet and keyboard curve, as the
 * best web replicas measure it. Every tap-started enter and exit rides it: a push and its pop over the reveal beat
 * (CH_PUSH_MS), a sheet, the keyboard.
 */
export const CH_EASE_IOS = [0.32, 0.72, 0, 1] as const;
/** The iOS curve as a CSS easing string. */
export const CH_EASE_IOS_CSS = `cubic-bezier(${CH_EASE_IOS.join(', ')})`;
/** CH_EASE_OUT as a CSS easing string, for WAAPI. */
export const CH_EASE_OUT_CSS = `cubic-bezier(${CH_EASE_OUT.join(', ')})`;
/** The iOS sheet curve: the quick chat's close, live pill out, and the down half of press dips. The iOS curve itself. */
export const CH_EASE_SHEET = CH_EASE_IOS;
/** A tapped push and its pop (S4.1): the reveal beat, on the iOS curve. A released swipe finishes on a spring instead. */
export const CH_PUSH_MS = CH_DUR.reveal * 1000;

/**
 * A cubic-bezier easing as a function of progress, `x` to `y` (the curve a CSS `cubic-bezier()` draws): where a running
 * WAAPI animation on that curve stands, read from its time. Newton's method, then bisection where it stalls.
 */
export function chBezier([x1, y1, x2, y2]: readonly [number, number, number, number]): (p: number) => number {
  const at = (a: number, b: number, t: number) => ((1 - 3 * b + 3 * a) * t + (3 * b - 6 * a)) * t * t + 3 * a * t;
  const slope = (a: number, b: number, t: number) => 3 * (1 - 3 * b + 3 * a) * t * t + 2 * (3 * b - 6 * a) * t + 3 * a;
  return (p) => {
    if (p <= 0) return 0;
    if (p >= 1) return 1;
    let t = p;
    for (let i = 0; i < 8; i++) {
      const dx = at(x1, x2, t) - p;
      if (Math.abs(dx) < 1e-6) return at(y1, y2, t);
      const d = slope(x1, x2, t);
      if (Math.abs(d) < 1e-6) break;
      t -= dx / d;
    }
    let lo = 0;
    let hi = 1;
    t = p;
    for (let i = 0; i < 30; i++) {
      const x = at(x1, x2, t);
      if (Math.abs(x - p) < 1e-6) break;
      if (x < p) lo = t;
      else hi = t;
      t = (lo + hi) / 2;
    }
    return at(y1, y2, t);
  };
}
export type ChSpringKind = keyof typeof CH_SPRINGS;

/**
 * Messages v2 beats in milliseconds (MOTION.md), named so a TSX file never carries a literal `duration:` or timer
 * length (clubhouse:check rejects the literal; a CSS use goes through a token in tokens.css instead). They are the
 * artifact's own numbers, not steps on the CH_DUR scale; `crossfade` is not here because Reduce Motion uses the shared
 * CH_FADE_MS (Q-05).
 *   fill      150  the words becoming the bubble: the green fill and ink coming up (MOT-SEND-6); a file or poll fades in
 *   fillInk   160  the same fill's ink, and an attach menu closing (MOT-ATT-2)
 *   arrow     200  the send arrow leaving the key (MOT-SEND-6), the desktop bar's hairline (MOT-THR-1)
 *   field     220  the field's placeholder fading back (MOT-SEND-8), the hover bar's slide (MSG-224)
 *   receipt   260  Delivered rising into place after the bubble lands (MOT-SEND-8)
 *   keyboard  480  the iOS keyboard's ride (MOT-KB-1), on CH_KEYBOARD_EASE
 *   reveal    520  content opening out (the reveal spring's own length)
 */
export const CH_MS = { fill: 150, fillInk: 160, arrow: 200, field: 220, receipt: 260, keyboard: 480, reveal: 520 } as const;
/** The iOS keyboard curve as a CSS easing string (--ch-ease-sheet in tokens.css is the same curve). */
export const CH_KEYBOARD_EASE = `cubic-bezier(${CH_EASE_SHEET.join(', ')})`;

/** framer's own reading of a visual duration and a bounce (motion-dom spring.mjs): ω = 2π / (1.2 × duration), ζ = 1 − bounce. */
function physics(kind: ChSpringKind): { omega: number; zeta: number } {
  const { visualDuration, bounce } = CH_SPRINGS[kind];
  return { omega: (2 * Math.PI) / (visualDuration * 1.2), zeta: Math.min(1, Math.max(0.05, 1 - bounce)) };
}

/**
 * A spring as a framer transition; instant when reduced. framer 13 drops the velocity of a spring given as
 * `visualDuration` and `bounce`, on a retarget and from a fling alike, so the same spring goes over as stiffness and
 * damping, which keep it. `velocity` is in the animated value's units per second.
 */
export function chSpring(kind: ChSpringKind = 'smooth', reduced = false, velocity?: number): Transition {
  if (reduced) return { duration: 0 };
  const { omega, zeta } = physics(kind);
  return { type: 'spring', stiffness: omega * omega, damping: 2 * zeta * omega, mass: 1, ...(velocity ? { velocity } : {}) };
}

/** Where the spring is at `t` seconds, as progress from 0 to 1, having started at `v0` progress per second (the closed form framer runs). */
export function chSpringAt(kind: ChSpringKind, t: number, v0 = 0): number {
  const { omega, zeta } = physics(kind);
  if (zeta >= 1) return 1 + (-1 + (v0 - omega) * t) * Math.exp(-omega * t);
  const wd = omega * Math.sqrt(1 - zeta * zeta);
  return 1 + Math.exp(-zeta * omega * t) * (-Math.cos(wd * t) + ((v0 - zeta * omega) / wd) * Math.sin(wd * t));
}

const SPRING_STEP_S = 1 / 240;
const SPRING_MAX_S = 1.5;

/**
 * The first WebKit that runs a `linear()` easing on the compositor (motion research 2026-12-03, section 2): CSS and WAAPI
 * `linear()` stay on the main thread before it (WebKit bug 281429), at 60 fps on a 120 Hz phone and 30 in Low Power Mode,
 * while `cubic-bezier()` on transform and opacity is accelerated.
 */
export const CH_LINEAR_ACCELERATED_WEBKIT = [27, 3] as const;

/**
 * Whether this engine runs a `linear()` easing on the compositor, read from a user agent (the runtime one by default).
 * Chromium and Gecko do; WebKit only from 27.3. It answers false only on a WebKit it can date below that, and true for
 * anything it cannot read (no navigator, a test DOM, an unknown engine), so the sampled spring stays the default.
 *   - Any iOS browser is WebKit, whatever it calls itself (CriOS, FxiOS, EdgiOS, the app's WKWebView). Safari carries
 *     `Version/27.2`; the others carry only the OS, `CPU iPhone OS 27_2 like Mac OS X`, which is the WebKit they run.
 *     iOS 26 and later may freeze that OS token at an older number: such a UA reads as older and gets the iOS curve,
 *     the safe side, and the override below can still pick linear() on the device.
 *   - On a Mac the OS token is frozen (10_15_7), so only Safari's `Version/` dates WebKit; a Mac web view without one
 *     reads as accelerated.
 */
export function chLinearAccelerated(ua: string | undefined = typeof navigator === 'undefined' ? undefined : navigator.userAgent): boolean {
  if (!ua) return true;
  const atLeast = (major: number, minor: number) => {
    const [M, m] = CH_LINEAR_ACCELERATED_WEBKIT;
    return major > M || (major === M && minor >= m);
  };
  const version = /\bVersion\/(\d+)(?:\.(\d+))?/.exec(ua);
  if (/\b(?:iPhone|iPad|iPod)\b|\bCPU (?:iPhone )?OS \d+_/.test(ua)) {
    if (version) return atLeast(Number(version[1]), Number(version[2] ?? 0));
    const os = /\bCPU (?:iPhone )?OS (\d+)_(\d+)/.exec(ua);
    return os ? atLeast(Number(os[1]), Number(os[2])) : false;
  }
  if (/\b(?:Chrome|Chromium|CriOS|Edg|OPR|Firefox)\//.test(ua) || !/\bAppleWebKit\//.test(ua)) return true;
  if (version && /\bSafari\//.test(ua)) return atLeast(Number(version[1]), Number(version[2] ?? 0));
  return true;
}

/** Where a device keeps its settle override (`chSettleMode`): 'linear' or 'cubic'; anything else is automatic. */
export const CH_SETTLE_KEY = 'ch-motion-settle';
let settleParamRead = false;

/**
 * How a gesture's settle runs here (B1, motion audit 2026-12-03; a helper pending device proof, not doctrine): `linear`
 * is the sampled spring, `cubic` the iOS curve at a velocity-matched length. Automatic is `linear` where the engine
 * accelerates it (chLinearAccelerated) and `cubic` where it does not. For an A/B on a real iPhone, open any page with
 * `?chSettle=linear` or `?chSettle=cubic` (stored in localStorage under CH_SETTLE_KEY until `?chSettle=auto`).
 */
export function chSettleMode(): 'linear' | 'cubic' {
  let stored: string | null = null;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      if (!settleParamRead) {
        settleParamRead = true;
        const asked = new URLSearchParams(window.location?.search ?? '').get('chSettle');
        if (asked === 'linear' || asked === 'cubic') window.localStorage.setItem(CH_SETTLE_KEY, asked);
        else if (asked === 'auto') window.localStorage.removeItem(CH_SETTLE_KEY);
      }
      stored = window.localStorage.getItem(CH_SETTLE_KEY);
    }
  } catch {
    // Storage blocked (a private window): automatic.
  }
  if (stored === 'linear' || stored === 'cubic') return stored;
  return chLinearAccelerated() ? 'linear' : 'cubic';
}

/** For tests: read `?chSettle` again on the next chSettleMode call. */
export function chResetSettleMode(): void {
  settleParamRead = false;
}

/** The iOS curve's starting slope, y1 / x1 = 0.72 / 0.32: how many times the average speed it leaves at. */
const IOS_CURVE_START_SLOPE = CH_EASE_IOS[1] / CH_EASE_IOS[0];
/** The velocity-matched cubic settle's bounds, in ms (S1): never shorter than 200, never longer than the reveal beat. */
const CUBIC_SETTLE_MIN_MS = 200;
const CUBIC_SETTLE_MAX_MS = CH_DUR_MS.reveal;

/** A spring's start speed (limited by `hold`) and how long it takes to stay within `rest` of its mark, in seconds. */
function springRun(kind: ChSpringKind, velocity: number, rest: number, hold: boolean): { v0: number; end: number } {
  let v0 = Math.max(-60, Math.min(60, Number.isFinite(velocity) ? velocity : 0));
  // Critically damped, the spring passes its mark only when it starts toward it faster than ω, and then by
  // (a / ω) e^(-1 - ω / a) of the distance, where a = v0 - ω (the peak of its closed form).
  const { omega, zeta } = physics(kind);
  const pass = (v: number) => (v <= omega ? 0 : ((v - omega) / omega) * Math.exp(-1 - omega / (v - omega)));
  if (hold && zeta >= 1 && pass(v0) > rest) {
    let lo = omega;
    let hi = v0;
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      if (pass(mid) > rest) hi = mid;
      else lo = mid;
    }
    v0 = lo;
  }
  let end = SPRING_STEP_S;
  for (let t = SPRING_STEP_S; t <= SPRING_MAX_S; t += SPRING_STEP_S) if (Math.abs(1 - chSpringAt(kind, t, v0)) > rest) end = t + SPRING_STEP_S;
  return { v0, end };
}

/**
 * The cubic settle's length (S1): the iOS curve leaves at 2.25 times its average speed, so to leave at `velocity`
 * (progress per second) it runs 2.25 / velocity seconds, between 200 ms and the kind's own settle (at most 520). Still,
 * or thrown away from its mark, it takes the kind's own settle.
 */
export function chCubicSettleMs(velocity: number, springMs: number): number {
  const most = Math.max(CUBIC_SETTLE_MIN_MS, Math.min(CUBIC_SETTLE_MAX_MS, springMs));
  if (!Number.isFinite(velocity) || velocity <= 0) return most;
  return Math.round(Math.max(CUBIC_SETTLE_MIN_MS, Math.min(most, (IOS_CURVE_START_SLOPE / velocity) * 1000)));
}

/**
 * The same spring as a timed curve, for what can't run a framer spring: a WAAPI exit, a CSS transition, the CSS
 * `linear()` token. `velocity` is in progress per second (a fling's pixels per second over the distance left). The
 * curve ends once it stays within `rest` of the mark, so an exit finishes as its part leaves sight rather than after
 * an invisible tail. `linear` is the CSS easing string to run it with; as `linear()` it samples the spring about once a
 * frame. Thrown at its mark faster than the spring can stop in the distance, a part passes it once and comes back, as a
 * real one would. With `hold` (a drawer at its open edge, the nav plate at its row) it passes by no more than `rest`
 * instead, starting no faster than that allows; only the smooth spring can promise it.
 *
 * Where `linear()` is not on the compositor (chSettleMode 'cubic': WebKit before 27.3), the settle is the iOS curve
 * instead, which the compositor does run, over chCubicSettleMs's length so it leaves at the finger's speed. `ease` then reads that
 * curve, so a caller catching it mid-flight finds the part where it is. It never passes its mark, and a curve cannot
 * match the spring's whole speed profile, only its start (S1's caveat). `settle` says which one this is.
 */
export function chSpringCurve(
  kind: ChSpringKind = 'smooth',
  { velocity = 0, rest = 0.001, hold = false }: { velocity?: number; rest?: number; hold?: boolean } = {},
): { ms: number; ease: (p: number) => number; linear: string; settle: 'linear' | 'cubic' } {
  const { v0, end } = springRun(kind, velocity, rest, hold);
  const springMs = Math.round(end * 1000);
  if (chSettleMode() === 'cubic') {
    return { ms: chCubicSettleMs(v0, springMs), ease: chBezier(CH_EASE_IOS), linear: CH_EASE_IOS_CSS, settle: 'cubic' };
  }
  const ease = (p: number) => (p <= 0 ? 0 : p >= 1 ? 1 : chSpringAt(kind, p * end, v0));
  // iOS before 17.2 throws on a linear() easing in animate(), so an engine without it (reached only through the
  // 'linear' override) gets the house curve in its place, read by `ease` too.
  const hasLinear = typeof CSS === 'undefined' || !CSS.supports || CSS.supports('transition-timing-function', 'linear(0, 1)');
  if (!hasLinear) return { ms: springMs, ease: chBezier(CH_EASE_OUT), linear: `cubic-bezier(${CH_EASE_OUT.join(', ')})`, settle: 'cubic' };
  const steps = Math.max(8, Math.round(springMs / 16));
  const points = Array.from({ length: steps + 1 }, (_, i) => (i === 0 ? 0 : i === steps ? 1 : +ease(i / steps).toFixed(4)));
  return { ms: springMs, ease, linear: `linear(${points.join(', ')})`, settle: 'linear' };
}

/** How long the shared smooth spring takes to settle, in ms (462): its physics, so a caller timing a copy of it never
 *  drifts from the spring, whichever settle this engine runs. CSS has no spring durations (S3.1). */
export const CH_SPRING_SETTLE_MS = Math.round(springRun('smooth', 0, 0.001, false).end * 1000);

/** A panel's content swap inside a fixed frame (a Settings section): a base crossfade with a 6px settle. */
// The presets below move by transform strings, not framer's x, y and scale: framer runs those on the main thread, and
// a transform string goes to the compositor (WAAPI) with the opacity, so a busy frame doesn't hold the move back
// (motion audit 2026-10-12). Same distances, same timing.
export const CH_ROUTE = {
  initial: { opacity: 0, transform: 'translateY(6px)' },
  animate: { opacity: 1, transform: 'translateY(0px)' },
  exit: { opacity: 0, transform: 'translateY(-4px)' },
  transition: chTween('base'),
} as const;

/** Popovers and menus: scale from the anchor edge (CH-1603). */
export const CH_POP = {
  initial: { opacity: 0, transform: 'translateY(-4px) scale(0.97)' },
  animate: { opacity: 1, transform: 'translateY(0px) scale(1)' },
  exit: { opacity: 0, transform: 'translateY(-2px) scale(0.98)' },
  transition: chTween('quick'),
} as const;

/** Content swap inside a fixed frame (for example, paging rounds). */
export function chSwap(direction: 1 | -1, reduced = false) {
  return {
    initial: { opacity: 0, transform: `translateX(${12 * direction}px)` },
    animate: { opacity: 1, transform: 'translateX(0px)' },
    exit: { opacity: 0, transform: `translateX(${-12 * direction}px)` },
    transition: chTween('base', reduced),
  } as const;
}

/**
 * Named exceptions (owner decision 2026-12-12, "Restore and push", PR #2980; docs/clubhouse/section-menu/MOTION.md 1): the phone
 * section menu, and only it, keeps two motions the vocabulary above bans. Its cards cascade in as the panel opens (Up
 * next, the tiles, the list; 150 ms, then 35 ms apart), and its plain-number tile figures rise to their value over the
 * reveal beat (whole numbers from 0, decimals from 90%). Reduce Motion gets fades only; Animations off, nothing.
 * scripts/clubhouse/check.mjs allows the figure rise in shell/SectionMenu.tsx alone, so no other surface copies it.
 * The CSS copies are --ch-menu-cascade-start, --ch-menu-cascade-step and --ch-menu-figure-start (tokens.css).
 */
export const CH_SECTION_MENU = {
  cascadeStartMs: 150,
  cascadeStepMs: 35,
  figureStartMs: 120,
  /** A horizontal pan that moves this far left before it moves this far down is a swipe to close (--ch-menu-drag-slop). */
  dragSlopPx: 6,
} as const;

/**
 * Named exceptions (owner decision 2026-12-13, docs/clubhouse/team-hub/MOTION.md 3 and 4):
 * Team Hub's "Next up" tabs, and only they, keep two motions the vocabulary above bans. A tab's cards rise in as it opens
 * (10px, 60 ms after the panel, then 40 ms apart, at most 8 steps, over 460 ms on the iOS curve), and its named figures
 * (Waiting on, the read margin, the Tasks board, the trip countdown and travelers) count up from 0 over the reveal beat,
 * and move old to new over the marks beat when they change in place. Reduce Motion gets fades only; Animations off,
 * nothing. scripts/clubhouse/check.mjs allows the count in screens/hub/next/HubFigure.tsx alone.
 */
export const CH_HUB_NEXT = {
  riseStartMs: 60,
  riseStepMs: 40,
  riseMs: 460,
  riseMaxSteps: 8,
  risePx: 10,
} as const;

/**
 * Named exception (Nick's pick of 17 Dec 2026, "make sure motion is well thought out and widgets of opening and creating
 * stuff"; docs/clubhouse/team-hub/MOTION.md, RD-003): Team Hub's board of score slips. Only the delays and steps are named
 * here; every duration is a CH_DUR_MS beat and every curve CH_EASE_IOS or CH_EASE_OUT.
 *   First view of the hub in a session (lib/motion-glide.ts firstView('team-hub')): tile i rises tileRisePx and fades in at
 *   tileStartMs + i x tileStepMs (tiles past tileMaxSteps start with the last), over the reveal beat. Counts start
 *   countStartMs after their tile's own rise begins and run the reveal beat; greens hole h start at greensStartMs + h x
 *   greensStepMs, each over the quick beat; meters, bars and the papers' fan start at growStartMs.
 *   Opening a tile: the workspace grows from the tile's rect to its place over the reveal beat; its title, line and rows
 *   rise stepRisePx from stepStartMs, stepGapMs apart (at most stepMaxSteps), over the base beat. Back is CH_POP_BACK_MS.
 * Reduce Motion: every one of these is a single CH_FADE_MS crossfade in place. Animations off: the final frame.
 * scripts/clubhouse/check.mjs allows the count in screens/hub/next/HubFigure.tsx (useHubCountUp's slips argument) alone.
 */
export const CH_HUB_SLIPS = {
  tileStartMs: 150,
  tileStepMs: 35,
  tileMaxSteps: 6,
  tileRisePx: 10,
  countStartMs: 120,
  greensStartMs: 260,
  greensStepMs: 20,
  growStartMs: 260,
  stepStartMs: 120,
  stepGapMs: 40,
  stepMaxSteps: 8,
  stepRisePx: 10,
} as const;

/**
 * Named exception (owner's choice 2026-12-13, signed off 2026-12-14; docs/clubhouse/team-stats-ledger/MOTION.md): the team
 * Strokes ledger's first view in a session (flag clubhouse_team_stats_ledger). Cards rise (card i at 60 + i x 40 ms, over
 * 460 ms, 10px), its figures count from 0 (at 120 ms, over 520 ms), the trend line draws (180 / 520) and its event pins fade
 * in after it, the gap ring fills (300 / 360), the "Where the strokes go" bars grow from the Tour line (bar j at 200 + j x 40,
 * over 360) and the heat table's rows fade in (row r at 380 + r x 40, over 180). All on the iOS curve, transform, opacity and
 * stroke-dashoffset only. Reduce Motion: one 180 ms fade of the body. Animations off: the final frame. scripts/clubhouse/check.mjs
 * allows the count in screens/stats/ledger/LedgerHero.tsx and PillarWidget.tsx alone.
 */
export const CH_STATS_LEDGER = {
  cardStartMs: 60,
  cardStepMs: 40,
  cardMs: 460,
  cardRisePx: 10,
  figureStartMs: 120,
  figureMs: 520,
  lineStartMs: 180,
  lineMs: 520,
  barStartMs: 200,
  barStepMs: 40,
  barMs: 360,
  rowStartMs: 380,
  rowStepMs: 40,
  rowMs: 180,
  /** Pins land as the line finishes: lineStartMs + lineMs, over the quick beat. */
  pinStartMs: 700,
  pinMs: 180,
  /** Reduce Motion: the body's one fade. */
  fadeMs: 180,
} as const;

/**
 * Named exception, pending Open decision 4 (docs/clubhouse/qualifier-leaderboard/MOTION.md and OPEN-DECISIONS.md: the owner
 * picked Zones + Race on 2026-12-16, and decision 4 asks him to confirm its motion as he did the Strokes ledger's; flag
 * the coach's phone qualifier board (`screens/qualifiers/board-v2/motion.ts`).
 *   No first-paint entrance (owner, 2026-12-17: the board appears all at once).
 *   A new round (a re-read that moved the board, or a round new since the coach last looked): after moveStart, a card that
 *   climbed slides with a lift (scale liftScale at liftAt, the lift shadow fading in and out, lift), the others slide
 *   without it (slide, slideLag later), a newly scored card enters from below (enterRisePx past enterOverPx, lift), the
 *   race dots and the ring tween to their new values (tween), the new round dot pops (popStart, pop) and the
 *   card's tint flashes once (flash). The banner drops in (bannerStart, bannerDropPx, the reveal beat).
 * MOTION.md's springy overshoot is not used: the gate allows no overshooting curve (motion-gate.test.ts), so every beat
 * rides the iOS curve or ease-out. The fact tiles do not count up (a count is a named figure: ui/HeroCount.tsx). All
 * transform, opacity and stroke-dashoffset. Reduce Motion and Animations off: nothing moves, values and order are final.
 */
export const CH_QUALIFIER_BOARD = {
  moveStartMs: 300,
  liftMs: 1100,
  liftScale: 1.035,
  liftAt: 0.45,
  slideMs: 900,
  slideLagMs: 80,
  enterRisePx: 40,
  enterOverPx: 6,
  enterScale: 0.94,
  tweenMs: 900,
  popStartMs: 350,
  popMs: 1000,
  flashMs: 1800,
  bannerStartMs: 120,
  bannerDropPx: 14,
  bannerScale: 0.96,
} as const;

/**
 * Named exceptions (owner, 2026-12-16: after listing "Animated statistics 9/10", "Physics-based motion" and "Materials
 * and lighting", Nick said "Alright let's get all the premium shit in there"; docs/clubhouse/DESIGN_RULES.md).
 *
 * The hero figures' first view (`lib/hero-count.ts`, `ui/HeroCount.tsx`, DigitRoll's `countIn`): Home's figures, the Stats
 * team and player hero figures and the Rounds season figures count once per screen per session, on the first view a client
 * renders (never over a page the server drew). From 0, or from `floorShare` of the figure for a decimal figure of
 * `floorFrom` or more (a scoring average counts 66.9 to 74.3, never from 0), over `ms` from `startMs` on the iOS curve,
 * ending exactly on the figure. Tabular figures under a hidden copy of the final text, so the width never moves; the final
 * figure is always the accessible text. Never under Reduce Motion or Animations off, never on a revisit.
 */
export const CH_HERO_COUNT = {
  startMs: 120,
  ms: 520,
  floorShare: 0.9,
  floorFrom: 20,
} as const;

/**
 * The trend lines' first view (same decision; `useFirstViewDraw` in `lib/motion-glide.ts`, `ui/charts/Line.tsx`'s
 * `firstView`): the main Stats trend lines and the player scoring trend draw along their length once per screen per
 * session, from `startMs` over `ms` on the iOS curve (stroke-dashoffset on a unit `pathLength`), the wash under a line
 * fades in with it, and each point fades in over `dotMs` as the line reaches it. Never under Reduce Motion or Animations
 * off, never on a revisit, never over a page the server drew.
 */
export const CH_LINE_DRAW = {
  startMs: 120,
  ms: 520,
  dotMs: 180,
} as const;
