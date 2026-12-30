// The motion gate's rules (e2e/clubhouse-gate/motion.ts), without a browser: each doctrine break is caught, the allowed
// motion passes, and the duration set comes from the real tokens.css.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SETTLE_EASE, SETTLE_MS, isSettle, judgeIdle, judgeMotion, motionTokens, namedBeats, type MotionRow } from '../../../e2e/clubhouse-gate/motion';
import { CH_EASE_IOS, CH_PALETTE_MS, CH_POP_BACK_MS, CH_DUR_MS, chCubicSettleMs } from '../../../src/clubhouse/lib/motion';

const css = readFileSync(join(process.cwd(), 'src/clubhouse/styles/tokens.css'), 'utf8');
const tokens = motionTokens(css);
const beats = namedBeats(css);
const row = (over: Partial<MotionRow> = {}): MotionRow => ({
  at: 1200, kind: 'CSSTransition', name: 'opacity', props: ['opacity'], duration: 180, delay: 0, iterations: 1, target: 'div.ch-x', pseudo: null, ...over,
});

describe('motionTokens', () => {
  it('reads the vocabulary durations from tokens.css and nothing else (MOTION-AND-VISUAL 3.2)', () => {
    // 140 (press) and 240 (expanding, thumb travel) are the redesign's times for both roles (tokens.css, 30 Dec 2026).
    expect([...tokens].sort((a, b) => a - b)).toEqual([0, 140, 180, 240, 300, 360, 525, 600]);
    // A retiring token's duration is off the scale: the old message beats, a word's rise, the loops.
    for (const ms of [120, 150, 200, 220, 250, 320, 420, 462, 900, 1900, 2800]) expect(tokens.has(ms), `${ms} ms`).toBe(false);
  });
});

describe('judgeMotion', () => {
  it('passes a token-timed opacity or transform change on an interaction', () => {
    expect(judgeMotion([row(), row({ props: ['transform'], duration: 300 })], { reduced: false, tokens, phase: 'interaction' })).toEqual([]);
  });
  it('counts any finite animation while a screen opens on its own as first paint, whenever hydration lands', () => {
    expect(judgeMotion([row({ at: 2400, kind: 'CSSAnimation', name: 'ch-qc-fade', target: 'ul.qc-starts' })], { reduced: false, tokens })[0]).toMatch(/^first-paint: ul\.qc-starts/);
  });
  it('ignores the Next dev overlay, treats 1 ms as an instant swap, and lets a JS spring run its physics length', () => {
    expect(judgeMotion([row({ target: 'nextjs-portal', props: ['letter-spacing'] })], { reduced: true, tokens })).toEqual([]);
    expect(judgeMotion([row({ duration: 1, name: 'ch-fade', kind: 'CSSAnimation' })], { reduced: true, tokens })).toEqual([]);
    expect(judgeMotion([row({ kind: 'Animation', name: '', duration: 350 })], { reduced: false, tokens, phase: 'interaction' })).toEqual([]);
    expect(judgeMotion([row({ kind: 'Animation', name: '', duration: 350 })], { reduced: true, tokens })[0]).toMatch(/^reduced: /);
  });
  it('passes the whole-page crossfade on first paint and a loop on any frame', () => {
    expect(judgeMotion([
      row({ at: 0, name: 'ch-route-in', target: 'div.ch-route-frame', duration: 180, kind: 'CSSAnimation' }),
      row({ at: 0, name: 'ch-shimmer', iterations: 'infinite', duration: 1900, kind: 'CSSAnimation' }),
    ], { reduced: false, tokens })).toEqual([]);
  });
  it('fails a layout property, an off-token duration, a first-paint entrance and a stagger', () => {
    const out = judgeMotion([
      row({ props: ['height'], target: 'div.ch-acc' }),
      row({ duration: 137, target: 'div.ch-odd', kind: 'CSSAnimation', name: 'ch-odd-in' }),
      row({ at: 40, kind: 'CSSAnimation', name: 'ch-rise', props: ['opacity', 'transform'], target: 'li.ch-row', delay: 80 }),
    ], { reduced: false, tokens });
    expect(out.some((b) => /^layout: div\.ch-acc .* height$/.test(b))).toBe(true);
    expect(out.some((b) => /^token: div\.ch-odd .* 137 ms/.test(b))).toBe(true);
    // An interrupted transition is shortened by the browser, so its length is not judged at run time.
    expect(judgeMotion([row({ duration: 155, name: 'background-color', props: ['background-color'] })], { reduced: false, tokens, phase: 'interaction' })).toEqual([]);
    expect(out.some((b) => /^first-paint: li\.ch-row animates .*stagger/.test(b))).toBe(true);
  });
  it('fails a flex-grow glide, which lays the row out again on every frame (ALL-C21)', () => {
    const out = judgeMotion([row({ name: 'flex-grow', props: ['flex-grow'], duration: 260, target: 'div.ch-zfw__seg' })], { reduced: false, tokens, phase: 'interaction' });
    expect(out).toEqual(['layout: div.ch-zfw__seg flex-grow animates flex-grow']);
  });
  it('fails a filter, a backdrop or a clip that animates, except on the approved designs (ALL-C13)', () => {
    const run = (prop: string, target: string, duration = 180) =>
      judgeMotion([row({ name: prop, props: [prop], duration, target })], { reduced: false, tokens, phase: 'interaction' });
    for (const prop of ['filter', 'backdrop-filter', 'clip-path']) expect(run(prop, 'div.ch-x'), prop).toEqual([`paint: div.ch-x ${prop} animates ${prop}`]);
    expect(run('clip-path', 'div.ch-bf-x__panel')).toEqual([]);
    expect(run('filter', 'div.ch-frame-route')).toEqual([]);
    // Approved for its own property only, and an instant swap is not motion.
    expect(run('filter', 'div.ch-bf-x__panel')).toHaveLength(1);
    expect(run('filter', 'div.ch-x', 0)).toEqual([]);
  });
  it('fails anything that runs under Reduce Motion, loops included', () => {
    const out = judgeMotion([row({ at: 2000 }), row({ iterations: 'infinite', duration: 1900, name: 'ch-shimmer' })], { reduced: true, tokens });
    expect(out).toHaveLength(2);
    expect(out.every((b) => b.startsWith('reduced: '))).toBe(true);
  });
  it('judges an interaction without the first-paint rule, but keeps layout and token rules', () => {
    const sheet = row({ at: 10, kind: 'CSSAnimation', name: 'ch-sheet-in', props: ['transform'], duration: 600, target: 'dialog.ch-fsheet' });
    expect(judgeMotion([sheet], { reduced: false, tokens, phase: 'interaction' })).toEqual([]);
    expect(judgeMotion([sheet], { reduced: false, tokens, phase: 'open' })).toHaveLength(1);
    expect(judgeMotion([{ ...sheet, props: ['height'] }], { reduced: false, tokens, phase: 'interaction' })[0]).toMatch(/^layout: /);
  });

  it('lets a zero-length swap through under Reduce Motion', () => {
    expect(judgeMotion([row({ duration: 0 })], { reduced: true, tokens })).toEqual([]);
  });

  it('under Reduce Motion allows only a 180 ms opacity fade, on an interaction or as the page crossfade (3.11)', () => {
    const fade = row({ kind: 'CSSAnimation', name: 'ch-fade', props: ['opacity'], duration: 180, target: 'dialog.ch-fsheet' });
    expect(judgeMotion([fade], { reduced: true, tokens, phase: 'interaction' })).toEqual([]);
    expect(judgeMotion([{ ...fade, target: 'div.ch-route-frame', name: 'ch-route-in' }], { reduced: true, tokens })).toEqual([]);
    // First paint is still, under Reduce Motion too.
    expect(judgeMotion([fade], { reduced: true, tokens })[0]).toMatch(/^reduced: dialog\.ch-fsheet/);
    // A travel, or a fade of any other length, still breaks.
    expect(judgeMotion([{ ...fade, props: ['opacity', 'transform'] }], { reduced: true, tokens, phase: 'interaction' })).toHaveLength(1);
    expect(judgeMotion([{ ...fade, duration: 300 }], { reduced: true, tokens, phase: 'interaction' })).toHaveLength(1);
  });
});

describe('judgeIdle', () => {
  it('names everything still running after load, loops marked, dev chrome ignored (3.1)', () => {
    expect(
      judgeIdle([
        { kind: 'CSSAnimation', name: 'ch-live', target: 'span.ch-cal-now', pseudo: null, iterations: 'infinite' },
        { kind: 'CSSTransition', name: 'opacity', target: 'div.ch-x', pseudo: '::after', iterations: 1 },
        { kind: 'CSSAnimation', name: 'pulse', target: 'nextjs-portal', pseudo: null, iterations: 'infinite' },
      ]),
    ).toEqual(['idle: div.ch-x::after opacity still runs after load', 'idle: span.ch-cal-now ch-live still runs after load (a loop)']);
    expect(judgeIdle([])).toEqual([]);
  });
  it('skips a scroll-driven animation: the large title fades with the person\'s scroll, never on its own (audit 2026-11-19)', () => {
    const lt = { kind: 'CSSAnimation', name: 'ch-lt-under', target: 'h1.ch-large-title', pseudo: null, iterations: 1 } as const;
    expect(judgeIdle([{ ...lt, timeline: 'ScrollTimeline' }, { ...lt, timeline: 'ViewTimeline' }])).toEqual([]);
    // On the document's clock, or from a recorder that did not say, it is still caught.
    expect(judgeIdle([{ ...lt, timeline: 'document' }])).toEqual(['idle: h1.ch-large-title ch-lt-under still runs after load']);
    expect(judgeIdle([lt])).toHaveLength(1);
  });
});

describe('judgeMotion and scroll timelines', () => {
  it('does not judge a scroll-driven animation as first paint or as Reduce Motion travel', () => {
    const lt = row({ kind: 'CSSAnimation', name: 'ch-lt-under', target: 'h1.ch-large-title', duration: 100, timeline: 'ScrollTimeline' });
    expect(judgeMotion([lt], { reduced: false, tokens })).toEqual([]);
    expect(judgeMotion([lt], { reduced: true, tokens })).toEqual([]);
    expect(judgeMotion([{ ...lt, timeline: 'document' }], { reduced: true, tokens })).toHaveLength(2);
  });
});

describe('named beats and the settle (motion audit 2026-12-03)', () => {
  const anim = (over: Partial<MotionRow>) => row({ kind: 'CSSAnimation', props: ['transform'], ...over });
  const judge = (rows: MotionRow[]) => judgeMotion(rows, { reduced: false, tokens, beats, phase: 'interaction' });

  it('reads the palette and the pulse beat from tokens.css, matching lib/motion.ts', () => {
    expect(beats.map((b) => [b.token, b.ms])).toEqual([['palette', CH_PALETTE_MS], ['pulse', CH_DUR_MS.press + CH_DUR_MS.release]]);
    // The tapped Back's pop is the quick beat now (RD-011): on the scale, so it needs no beat of its own.
    expect(tokens.has(CH_POP_BACK_MS)).toBe(true);
    expect(CH_PALETTE_MS).toBe(100);
    // A named beat is not a token.
    for (const ms of [312, 100, 480]) expect(tokens.has(ms), `${ms} ms`).toBe(false);
  });

  it('passes each named beat on its own element', () => {
    expect(judge([
      anim({ name: 'ch-vt-pop-old', target: 'html', pseudo: '::view-transition-old(root)', duration: CH_POP_BACK_MS }),
      anim({ name: 'ch-route-pop', target: 'div.ch-route-frame', duration: CH_POP_BACK_MS }),
      anim({ name: 'ch-cmd-in', target: 'dialog.ch-cmd', duration: 100 }),
      anim({ name: 'ch-pulse', target: 'span.ch-live-dot.ch-pulse', duration: 480, easing: 'cubic-bezier(0.29, 0.51, 0.03, 1)' }),
    ])).toEqual([]);
  });

  it('fails a named beat anywhere else: it is not a blanket allowance', () => {
    expect(judge([
      anim({ name: 'ch-fade', target: 'div.ch-card', duration: 312 }),
      anim({ name: 'ch-fade', target: 'div.ch-menu', duration: 100 }),
      anim({ name: 'ch-arrive', target: 'span.ch-dot', duration: 480 }),
      anim({ name: 'ch-cmd-in', target: 'dialog.ch-cmd', duration: 312 }),
    ])).toEqual([
      'token: dialog.ch-cmd ch-cmd-in runs 312 ms, not a --ch-dur-* duration',
      'token: div.ch-card ch-fade runs 312 ms, not a --ch-dur-* duration',
      'token: div.ch-menu ch-fade runs 100 ms, not a --ch-dur-* duration',
      'token: span.ch-dot ch-arrive runs 480 ms, not a --ch-dur-* duration',
    ]);
  });

  it('passes a settle on the iOS curve inside the clamp, and nothing off the curve or outside it', () => {
    const ios = 'cubic-bezier(0.29, 0.51, 0.03, 1)';
    expect(judge([200, 347, 462, 600].map((ms) => anim({ name: 'settle', target: 'div.ch-sheet', duration: ms, easing: ios })))).toEqual([]);
    expect(judge([
      anim({ name: 'a', target: 'div.ch-sheet', duration: 347, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }),
      anim({ name: 'b', target: 'div.ch-sheet', duration: 347 }),
      anim({ name: 'c', target: 'div.ch-sheet', duration: 700, easing: ios }),
      anim({ name: 'd', target: 'div.ch-sheet', duration: 150, easing: ios }),
    ])).toHaveLength(4);
    expect(isSettle({ easing: 'cubic-bezier(0.29,0.51,0.03,1)', duration: 300 })).toBe(true);
    expect(isSettle({ easing: undefined, duration: 300 })).toBe(false);
  });

  it('the settle rule is the curve and clamp lib/motion.ts actually runs', () => {
    expect(SETTLE_EASE).toBe(`cubic-bezier(${CH_EASE_IOS.join(',')})`);
    expect(chCubicSettleMs(0.001, 10_000)).toBe(SETTLE_MS[1]);
    expect(chCubicSettleMs(1_000, 462)).toBe(SETTLE_MS[0]);
  });
});
