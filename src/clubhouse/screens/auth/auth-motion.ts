import type { Transition, Variants } from 'motion/react';
import { CH_DUR } from '../../lib/motion';

/**
 * The welcome's choreography, straight from the owner's design
 * (design/handoff/auth/src/login.css): the one place in Clubhouse with its own
 * easings, durations and delays, because this is a cinematic moment and not UI
 * (a scoped exception to D-64, written up in docs/clubhouse/pages/P015-auth/DESIGN.md).
 * Nothing staggers through the framework (`staggerChildren` is banned); each
 * piece carries its own delay, and the items' delay is their index times a step.
 *
 * Variants live out here so a render never builds them again. All of it animates
 * transform and opacity; greeting text stays sharp during its entrance. Transform as a
 * string (`translate(x, y)`), not framer's `x`/`y`: Motion hands strings to the compositor
 * (WAAPI), so the welcome keeps moving while the dashboard loads behind it (owner,
 * 2026-10-15: right after Sign in it was choppy).
 * Times are seconds from when the welcome mounts.
 */
export interface AuthCustom {
  /** Reduced motion, or Animations off in Settings: nothing moves, and every place lands in a millisecond. */
  reduced: boolean;
  /** The OS Reduce Motion setting: a piece still fades in, over the app's quick beat. Animations off leaves this out. */
  fade?: boolean;
  /** An item's place in the card's list, for its delay. */
  index?: number;
}

type Bezier = readonly [number, number, number, number];
const OUT: Bezier = [0.2, 0.8, 0.2, 1];
const SMOOTH: Bezier = [0.32, 0.72, 0, 1];

/** CH-15601 first paint and the sign-in landing, CH-15602 the welcome drawing, CH-15603 its scene; CH-15605 reduced motion is a fade with no movement. */
/**
 * The card's rows arrive with the card (owner, 2026-11-12: "the what you missed UI is sloppy during the animation"). They
 * used to start 0.3s after it, 0.14s apart, each fading on its own, so the card stood empty (its header and Continue) and
 * the rows popped in one by one; on a phone that is a tall blank card. Now the rows share the card's fade and only settle
 * a few pixels a beat apart, and the card is opaque in 0.4s (its rise still takes 0.9s), so it is not see-through over the
 * moving course for a second. Leaving, every piece is gone in 0.24s while it slides, not a ghost over the fold.
 *
 * The cards start with the name (1 Jan 2027): they waited until it had landed, so the page stood empty for two seconds.
 */
export const WELCOME_AT = { scrim: 0.2, mark: 0.3, date: 0.5, line1: 0.64, name: 1.05, card: 0.9, cardStep: 0.08, items: 0.9, itemStep: 0.05, hint: 1.4 } as const;
export const WELCOME_TAKES = { scrim: 1.4, mark: 0.7, date: 0.7, line1: 1.0, name: 1.1, card: 0.9, cardFade: 0.4, item: 0.7, hint: 0.7, leave: 0.42, leaveFade: 0.24 } as const;

/** Reduced motion: a place changes in a millisecond, and only the fade takes time. */
const ONE_MS = 0.001;

const tx = (takes: number, after: number, ease: Bezier, c: AuthCustom): Transition =>
  c.reduced ? { duration: ONE_MS, delay: 0, ...(c.fade ? { opacity: { duration: CH_DUR.quick, ease: 'linear' } } : {}) } : { duration: takes, delay: after, ease: [...ease] };

/** The welcome leaving: each piece slides 28px left and fades, together. Reduced motion fades only, over the fade beat. */
const leave = (c: AuthCustom) =>
  c.reduced
    ? { opacity: 0, transition: { duration: CH_DUR.fade } }
    : {
        opacity: 0,
        transform: 'translate(-28px, 0px)',
        transition: { transform: tx(WELCOME_TAKES.leave, 0, OUT, c), opacity: tx(WELCOME_TAKES.leaveFade, 0, OUT, c) },
      };

export const welcomeScrim: Variants = {
  hidden: { opacity: 0 },
  show: (c: AuthCustom) => ({ opacity: 1, transition: tx(WELCOME_TAKES.scrim, WELCOME_AT.scrim, OUT, c) }),
  leave,
};
export const welcomeMark: Variants = {
  hidden: { opacity: 0 },
  show: (c: AuthCustom) => ({ opacity: 1, transition: tx(WELCOME_TAKES.mark, WELCOME_AT.mark, OUT, c) }),
};
export const welcomeBody: Variants = { hidden: {}, show: {}, leave };
export const welcomeDate: Variants = {
  hidden: { opacity: 0, transform: 'translate(0px, 10px)' },
  show: (c: AuthCustom) => ({ opacity: 1, transform: 'translate(0px, 0px)', transition: tx(WELCOME_TAKES.date, WELCOME_AT.date, OUT, c) }),
};
/** The greeting rises without blurring readable text (owner clarity correction). */
export const welcomeLine1: Variants = {
  hidden: { opacity: 0, transform: 'translate(0px, 16px)' },
  show: (c: AuthCustom) => ({ opacity: 1, transform: 'translate(0px, 0px)', transition: tx(WELCOME_TAKES.line1, WELCOME_AT.line1, OUT, c) }),
};
/**
 * The name rises out of its own clipped line. It also fades in, a beat behind the rise: while the name is still below the
 * clip, its cap height is the first thing to cross the line, and unfaded that read as a dash under "Good morning," (a
 * still captured in that half second showed the greeting with no name, only the bar of the T).
 */
export const welcomeName: Variants = {
  hidden: { opacity: 0, transform: 'translate(0px, 108%)' },
  show: (c: AuthCustom) => ({
    opacity: 1,
    transform: 'translate(0px, 0%)',
    transition: c.reduced
      ? tx(WELCOME_TAKES.name, WELCOME_AT.name, SMOOTH, c)
      : {
          transform: { duration: WELCOME_TAKES.name, delay: WELCOME_AT.name, ease: [...SMOOTH] },
          opacity: { duration: CH_DUR.base, delay: WELCOME_AT.name + 0.12, ease: [...OUT] },
        },
  }),
};
/** The cards land in the order they are read: `index` is the place on the board. */
const cardAt = (c: AuthCustom) => WELCOME_AT.card + (c.index ?? 0) * WELCOME_AT.cardStep;
export const welcomeCard: Variants = {
  hidden: { opacity: 0, transform: 'translate(0px, 18px)' },
  show: (c: AuthCustom) => ({
    opacity: 1,
    transform: 'translate(0px, 0px)',
    transition: c.reduced
      ? tx(WELCOME_TAKES.card, cardAt(c), SMOOTH, c)
      : { transform: tx(WELCOME_TAKES.card, cardAt(c), SMOOTH, c), opacity: tx(WELCOME_TAKES.cardFade, cardAt(c), OUT, c) },
  }),
  leave,
};
/** A row rides the card's fade (no opacity of its own) and settles 6px, a beat behind the row above it. */
export const welcomeItem: Variants = {
  hidden: { transform: 'translate(0px, 6px)' },
  show: (c: AuthCustom) => ({ transform: 'translate(0px, 0px)', transition: tx(WELCOME_TAKES.item, WELCOME_AT.items + (c.index ?? 0) * WELCOME_AT.itemStep, SMOOTH, c) }),
};
export const welcomeHint: Variants = {
  hidden: { opacity: 0 },
  show: (c: AuthCustom) => ({ opacity: 1, transition: tx(WELCOME_TAKES.hint, WELCOME_AT.hint, OUT, c) }),
  leave,
};

/** The hand-off's timeline, in milliseconds (the lift, then the fold; the destination is asked for as the fold lands). */
export const HANDOFF_MS = { lift: 420, navigate: 1000, plain: 520, reducedNavigate: 240 } as const;
/**
 * Phone: the welcome carries on by itself, so sign-in flows into the dashboard with the fold and no tap (owner, 2026-10-01,
 * Q-137). Continue still goes sooner. The time is counted from when the cards are on the page and still, because they are
 * there to be read: the next event, the last round, the news. Touching them stops the clock, and an event that is waiting
 * for a reply never starts it. `cap` is for cards that never arrive.
 */
export const WELCOME_PHONE_AUTO_MS = 6000;
export const WELCOME_LANDED_MS = 1700;
export const WELCOME_PHONE_CAP_MS = 10_000;
/** The form leaving on the sign-in page, before the welcome route takes over. */
export const OPENING_MS = 720;
/**
 * When the gate screens (join, staff invite, the reset) ask for the dashboard, into their own leaving: the sheet's slide is
 * front-loaded (the auth ease), so at 430ms it is about 95% off the screen. Sign in no longer uses it (`openingDone`).
 */
export const OPENING_PUSH_MS = 430;
/** How long "you're on the team" is seen before the dashboard: the seal lands at 0.56s, then the team is there to be read. */
export const JOINED_SEEN_MS = 2400;
/** The longest sign in waits for its opening to finish before it asks for the welcome anyway (a transition that never ran). */
export const OPENING_WAIT_MAX_MS = 900;

/**
 * Sign in → welcome: resolves once the form's panel has finished leaving (its transform transition ends), or after
 * OPENING_WAIT_MAX_MS. Listen before the opening starts. The welcome used to be asked for 430ms into the 720ms opening:
 * the route swap then took the panel off the screen mid-slide (a cut, not a slide), and the welcome's mount (its route
 * and a second course) landed in the middle of the motion (WebKit, 2026-11-29: the swap at ~380ms, the panel at 892px
 * one frame and gone the next; owner, "after you click sign in that motion is choppy and awful"). Asked for once the panel
 * is gone, the swap and the mount land on a still frame: the course at rest, full frame, which is the welcome's own first
 * frame. The round trip that made "at the end" slow before is gone too: sign in now prefetches the exact welcome address
 * the moment the sign-in lands, so the request runs alongside the opening.
 */
export function openingDone(panel: Element | null | undefined, reduced: boolean): Promise<void> {
  const cap = reduced ? 100 : OPENING_WAIT_MAX_MS;
  return new Promise((resolve) => {
    let settled = false;
    const onEnd = (e: Event) => {
      if (e.target === panel && (e as TransitionEvent).propertyName === 'transform') finish();
    };
    const finish = () => {
      if (settled) return;
      settled = true;
      panel?.removeEventListener('transitionend', onEnd);
      window.clearTimeout(timer);
      resolve();
    };
    panel?.addEventListener('transitionend', onEnd);
    const timer = window.setTimeout(finish, cap);
  });
}
/** Where the phone's sign-in sheet rises over the keyboard (SignIn's useKeyboardLift): a touch screen at phone width. */
export const KB_LIFT_QUERY = '(max-width: 820px) and (pointer: coarse), (max-height: 500px) and (pointer: coarse)';
