// Pure rules for the motion gate (e2e/clubhouse-motion-gate.spec.ts), kept apart so they are unit tested
// (e2e/clubhouse-gate/__tests__/motion.test.ts) without a browser.

export type MotionRow = {
  at: number;
  kind: string;
  name: string;
  props: string[];
  duration: number | null;
  delay: number;
  iterations: number | 'infinite';
  target: string;
  pseudo: string | null;
  /**
   * What drives it: `document` (time, the default when absent) or a scroll or view timeline (`ScrollTimeline`,
   * `ViewTimeline`), or `none`. A scroll-driven animation (the large title's `ch-lt-under`, shell.css) moves only as the
   * person scrolls: it is never motion on its own, so neither rule below judges it.
   */
  timeline?: string;
  /**
   * The curve it runs on: the effect's own easing, or for a CSS keyframe animation (whose effect timing is linear) the
   * first keyframe's. Recorded by the gate since 2026-12-03; absent in older rows.
   */
  easing?: string;
};

/** Whether an animation runs on time. A scroll or view timeline is driven by the person's own scroll, never by the clock. */
export function runsOnTime(r: { timeline?: string }): boolean {
  return r.timeline == null || r.timeline === 'document';
}

/** Properties whose animation recalculates layout on every frame (the same set the CSS ratchet and the probe use). */
export const LAYOUT_PROPS = new Set([
  'width', 'height', 'min-width', 'min-height', 'max-width', 'max-height', 'top', 'left', 'right', 'bottom', 'inset',
  'margin', 'margin-top', 'margin-bottom', 'margin-left', 'margin-right', 'margin-block', 'margin-inline',
  'padding', 'padding-top', 'padding-bottom', 'padding-left', 'padding-right', 'padding-block', 'padding-inline',
  'grid-template-rows', 'grid-template-columns', 'font-size', 'line-height', 'border-width', 'flex-basis', 'gap',
  'row-gap', 'column-gap', 'letter-spacing', 'flex-grow',
]);

/**
 * Properties the browser repaints on every frame (transform and opacity are the only two it does not): a filter's blur, a
 * backdrop's, a clip's edge.
 */
export const PAINT_PROPS = new Set(['filter', 'backdrop-filter', '-webkit-backdrop-filter', 'clip-path']);

/**
 * The approved designs that repaint as they move, each on its own element and property only. Anything else that animates a
 * paint property is a break. The list may only shrink.
 */
export const PAINT_APPROVED: readonly { where: RegExp; prop: string; why: string }[] = [
  { where: /\.ch-bf-x__panel\b/, prop: 'clip-path', why: 'the bell card grows from its own height (bell-focus.css)' },
  { where: /\.ch-frame-route\b/, prop: 'filter', why: 'the page dims behind the section menu (docs/clubhouse/section-menu)' },
  { where: /\.ch-app\b/, prop: 'filter', why: 'the page blurs behind the glass (docs/clubhouse/top-bar/MOTION.md)' },
  { where: /^svg/, prop: 'clip-path', why: 'the Ribbon wipes in on its first view (DESIGN_RULES, data-ch-draw-wipe)' },
];

/** The six durations of the motion vocabulary (MOTION-AND-VISUAL 3.2): press, quick, base, release, marks, reveal. */
export const VOCABULARY = ['press', 'quick', 'base', 'release', 'marks', 'reveal'] as const;

/**
 * The durations a finite animation may run for, in ms, read from tokens.css: the six vocabulary durations (`--ch-dur-press`
 * and so on, every declaration including the reduced-motion and Animations-off overrides), and 0. A retiring token's
 * duration (`--ch-dur-word`, `--ch-dur-msg-*`, ...) is not on the scale (3.2: "Delete every other duration").
 */
export function motionTokens(css: string): Set<number> {
  const values = new Set<number>([0]);
  const names = VOCABULARY.join('|');
  for (const m of css.matchAll(new RegExp(`--ch-dur-(?:${names})\\s*:\\s*([\\d.]+)(ms|s)\\s*;`, 'g'))) {
    values.add(Math.round(Number(m[1]) * (m[2] === 's' ? 1000 : 1)));
  }
  return values;
}

/**
 * The named beats off the scale (MOTION-AND-VISUAL 3.2 as amended by the motion audit 2026-12-03; `.claude/rules/clubhouse.md`):
 * each is a duration that passes the token rule only on its own element, never anywhere else.
 *   - `pop-back` (`--ch-dur-pop-back`, 312): a tapped Back pops over 0.6 of the push, on the page transition (a view
 *     transition's pseudo-elements or the route frame).
 *   - `palette` (`--ch-dur-palette`, 100): the command palette opens (`.ch-cmd*`).
 *   - `pulse` (press + release, 390): one beat of the live pulse (`.ch-pulse`, motion.css), named by its keyframes.
 */
export type NamedBeat = { token: string; ms: number; where: RegExp };

/** The whole-page crossfade (shell/RouteFrame.tsx, styles/shell.css) is the one finite animation a screen may open with. */
const ROUTE_FRAME = /ch-(route|rf|vt|page)|route-?frame|view-transition/i;
const BEAT_PLACES: Record<string, RegExp> = { 'pop-back': ROUTE_FRAME, palette: /\.ch-cmd\b|\.ch-cmd-/ };

/** The named beats read from tokens.css: every declared value of each (0 is already on the scale), and the pulse beat. */
export function namedBeats(css: string): NamedBeat[] {
  const out: NamedBeat[] = [];
  const ms = (v: string, unit: string) => Math.round(Number(v) * (unit === 's' ? 1000 : 1));
  for (const [token, where] of Object.entries(BEAT_PLACES)) {
    const seen = new Set<number>();
    for (const m of css.matchAll(new RegExp(`--ch-dur-${token}\\s*:\\s*([\\d.]+)(ms|s)\\s*;`, 'g'))) {
      const v = ms(m[1]!, m[2]!);
      if (v > 0 && !seen.has(v)) {
        seen.add(v);
        out.push({ token, ms: v, where });
      }
    }
  }
  // The pulse beat is up over the press beat and back over the release beat: the root declarations of each (the first).
  const first = (name: string) => {
    const m = css.match(new RegExp(`--ch-dur-${name}\\s*:\\s*([\\d.]+)(ms|s)\\s*;`));
    return m ? ms(m[1]!, m[2]!) : null;
  };
  const press = first('press');
  const release = first('release');
  if (press != null && release != null) out.push({ token: 'pulse', ms: press + release, where: /(^|\s)ch-pulse$/ });
  return out;
}

/**
 * A settle from `chSpringCurve` on WebKit before 27.3 (lib/motion.ts, `chCubicSettleMs`): the iOS curve over 2.25 / v
 * seconds, clamped to 200 to 520 ms, so its length depends on the release speed and is never a token. The curve and the
 * clamp are pinned against lib/motion.ts by scripts/clubhouse/__tests__/motion-gate-rules.test.ts.
 */
export const SETTLE_EASE = 'cubic-bezier(0.32,0.72,0,1)';
export const SETTLE_MS: readonly [number, number] = [200, 520];

/** Whether a row is a settle: on the iOS curve and inside the clamp. */
export function isSettle(r: Pick<MotionRow, 'easing' | 'duration'>): boolean {
  const ease = (r.easing ?? '').replace(/\s+/g, '');
  return ease === SETTLE_EASE && r.duration != null && r.duration >= SETTLE_MS[0] && r.duration <= SETTLE_MS[1];
}

/** Reduce Motion is a quick fade (3.11, `CH_FADE_MS`): the one animation it allows, opacity only, on an interaction. */
export const REDUCED_FADE_MS = 180;

/** Next's development overlay, present only under `next dev`. */
const DEV_CHROME = /^nextjs-portal/;
/** At or under this, a run is an instant swap. */
const INSTANT_MS = 1;


/** One sentence per break, sorted and deduplicated so the known list compares exactly. */
export function judgeMotion(
  rows: MotionRow[],
  { reduced, tokens, beats = [], phase = 'open' }: { reduced: boolean; tokens: Set<number>; beats?: NamedBeat[]; phase?: 'open' | 'interaction' },
): string[] {
  const out = new Set<string>();
  for (const r of rows) {
    // Next's development indicator is dev chrome, not the app (the gate hides it the same way).
    if (DEV_CHROME.test(r.target)) continue;
    if (!runsOnTime(r)) continue;
    // React's generated ids (useId: `_R_1ue9b5…_`, `:r3:`) change between builds, so they never name a target.
    const target = r.target.replace(/#(?:_R_[\w]+_|:r[\w]+:)/g, '');
    const where = `${target}${r.pseudo ?? ''} ${r.name || r.kind}`.trim();
    const finite = r.iterations !== 'infinite';
    // A 1 ms run is how reduced motion swaps at once and still fires animationend: it is an instant swap, not motion.
    const moves = r.duration != null && r.duration > INSTANT_MS;
    const layout = r.props.filter((p) => LAYOUT_PROPS.has(p));
    if (layout.length) out.add(`layout: ${where} animates ${layout.join(', ')}`);
    const paint = moves ? r.props.filter((p) => PAINT_PROPS.has(p) && !PAINT_APPROVED.some((a) => a.prop === p && a.where.test(target))) : [];
    if (paint.length) out.add(`paint: ${where} animates ${paint.join(', ')}`);
    // A CSS keyframe animation runs on the --ch-dur-* scale. Two kinds are not judged here: a JS spring (a Web Animation
    // from lib/motion.ts) runs as long as its physics takes (CH_SPRINGS, pinned by its own tests), and a CSS transition
    // that is interrupted and reversed (a hover, a press) is shortened by the browser to the distance left, so its length
    // depends on timing. Transition durations are held to the tokens statically, by the CSS ratchet and lint.
    // A named beat passes only on its own element; a settle passes on the iOS curve inside its clamp.
    const onBeat = beats.some((b) => b.ms === r.duration && b.where.test(where));
    if (finite && moves && r.kind === 'CSSAnimation' && !tokens.has(r.duration!) && !onBeat && !isSettle(r)) {
      out.add(`token: ${where} runs ${r.duration} ms, not a --ch-dur-* duration`);
    }
    // Under Reduce Motion every travel becomes a 180 ms opacity fade (3.11): a fade on an interaction, or the whole-page
    // crossfade, is the change still reading; anything else that moves is a break.
    const fade = finite && r.props.length > 0 && r.props.every((p) => p === 'opacity') && r.duration === REDUCED_FADE_MS;
    const fadeAllowed = fade && (phase === 'interaction' || ROUTE_FRAME.test(where));
    // These two name the element only: whether the browser runs a fade as a CSS transition or a Web Animation, and for
    // how long, varies run to run (seen on 15 Nov), while the element that moves does not.
    const who = `${target}${r.pseudo ?? ''}`;
    if (reduced) {
      if (moves && !fadeAllowed) out.add(`reduced: ${who} moves under Reduce Motion${finite ? '' : ' (a loop)'}`);
    } else if (phase === 'open' && finite && moves && !ROUTE_FRAME.test(where)) {
      out.add(`first-paint: ${who} animates as the screen opens${r.delay > 0 ? ' (delayed: a stagger)' : ''}`);
    }
  }
  return [...out].sort();
}

/** A running animation, read once after a screen has loaded and sat idle. */
export type IdleRow = { kind: string; name: string; target: string; pseudo: string | null; iterations: number | 'infinite'; timeline?: string };

/**
 * After load and a second of idle, nothing runs (3.1: content never moves on its own; the working dots are the one loop,
 * and only while work runs). One sentence per element still animating. A scroll-driven animation counts as `running` for
 * as long as its page can scroll, but it only moves while the person scrolls, so it is not idle motion (audit 2026-11-19:
 * the large title's fade was 29 of the gate's 31 failures).
 */
export function judgeIdle(rows: IdleRow[]): string[] {
  const out = new Set<string>();
  for (const r of rows) {
    if (DEV_CHROME.test(r.target)) continue;
    if (!runsOnTime(r)) continue;
    const target = r.target.replace(/#(?:_R_[\w]+_|:r[\w]+:)/g, '');
    out.add(`idle: ${target}${r.pseudo ?? ''} ${r.name || r.kind} still runs after load${r.iterations === 'infinite' ? ' (a loop)' : ''}`.replace(/\s+/g, ' '));
  }
  return [...out].sort();
}
