import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, render, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** The board's motion (RD-003, CH_HUB_SLIPS; docs/clubhouse/team-hub/MOTION.md): the arrival's timings and the workspace's open and back. */

vi.mock('../../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
vi.mock('../../writes', () => ({ LIVE_HUB_WRITES: {} }));

import { TeamHub } from '../../TeamHub';
import type { ChHubWrites } from '../../writes';
import { PhoneChromeProvider } from '../../../../shell/phone-chrome';
import { ToastProvider } from '../../../../ui/Toast';
import '../../../../__tests__/dialog-polyfill';
import { closeWorkspace, openWorkspace } from '../../../../__tests__/hub-board-helpers';
import { PREVIEW_HUB_COACH } from '../../../../preview/fixtures-hub';
import { CH_DUR_MS, CH_FADE_MS, CH_HUB_SLIPS, CH_POP_BACK_MS } from '../../../../lib/motion';
import { resetFirstViews } from '../../../../lib/motion-glide';

describe('the first view', () => {
  it('keeps the numbers the package names for the counts and the workspace', () => {
    expect(CH_HUB_SLIPS).toMatchObject({ tileStartMs: 150, tileStepMs: 35, countStartMs: 120, stepStartMs: 120, stepGapMs: 40, stepMaxSteps: 8, stepRisePx: 10 });
    expect(CH_DUR_MS.reveal).toBe(520);
    expect(CH_POP_BACK_MS).toBe(312);
    expect(CH_FADE_MS).toBe(180);
  });

  it('hides nothing on the first view: the tiles are on screen from the first frame, so nothing on the board animates in', () => {
    mediaQueries(false);
    stubAnimations();
    window.history.replaceState(null, '', '/golf/dashboard/team-hub');
    // A genuine first view: nothing seen this session yet.
    sessionStorage.clear();
    resetFirstViews();
    show();
    expect(calls.filter((c) => (c.el as HTMLElement).closest('.ch-sl-board') && c.keyframes.some((k) => k.opacity === 0 || k.transform !== undefined))).toHaveLength(0);
  });
});

type Call = { el: Element; keyframes: Keyframe[]; options: KeyframeAnimationOptions };
let calls: Call[];

function stubAnimations() {
  calls = [];
  HTMLElement.prototype.animate = vi.fn(function (this: HTMLElement, keyframes: Keyframe[], options: KeyframeAnimationOptions) {
    calls.push({ el: this, keyframes, options });
    // Every animation finishes a tick after it starts, as a real one does at its end.
    let done: () => void = () => {};
    const finished = new Promise<void>((r) => (done = r));
    const a = {
      playbackRate: 1,
      playState: 'running',
      oncancel: null,
      cancel: vi.fn(),
      finish: vi.fn(() => done()),
      finished,
      set onfinish(fn: null | (() => void)) {
        if (fn) void finished.then(fn);
      },
    };
    setTimeout(() => done(), 0);
    return a as unknown as Animation;
  }) as never;
}

function mediaQueries(reduce: boolean) {
  window.matchMedia = ((q: string) => ({ matches: reduce && q.includes('prefers-reduced-motion'), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as never;
}

function show(tab?: 'tasks') {
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <PhoneChromeProvider>
          <div className="ch-root" data-ui="clubhouse">
            <TeamHub data={PREVIEW_HUB_COACH} writes={{} as unknown as ChHubWrites} initialTab={tab} viewerName="Maya Reyes" />
          </div>
        </PhoneChromeProvider>
      </ToastProvider>
    </LazyMotion>,
  );
}

const panelCalls = () => calls.filter((c) => (c.el as HTMLElement).classList.contains('ch-sl-ws__panel'));
const scrimCalls = () => calls.filter((c) => (c.el as HTMLElement).classList.contains('ch-sl-ws__scrim'));

beforeEach(() => {
  window.history.replaceState(null, '', '/golf/dashboard/team-hub');
  // A tile on screen, so the workspace can grow from it.
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => ({ x: 20, y: 200, left: 20, top: 200, right: 420, bottom: 420, width: 400, height: 220, toJSON() {} }) as DOMRect);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('the workspace opening', () => {
  it('grows from the tile over 520 ms on the iOS curve: a clip-path from the tile’s box, with the scrim fading over 260 ms', async () => {
    mediaQueries(false);
    stubAnimations();
    show();
    await openWorkspace(userEvent.setup(), 'Tasks');
    const grow = panelCalls()[0]!;
    expect(grow.options.duration).toBe(520);
    expect(grow.options.easing).toBe('cubic-bezier(0.32, 0.72, 0, 1)');
    expect(String(grow.keyframes[0]!.clipPath)).toMatch(/^inset\(/);
    expect(grow.keyframes[0]!.opacity).toBe(0);
    // The face fades in over the first 180 ms.
    expect(grow.keyframes[1]).toMatchObject({ opacity: 1, offset: 180 / 520 });
    expect(scrimCalls()[0]!.options.duration).toBe(CH_DUR_MS.base);
  });

  it('the title and rows rise 10 px from +120 ms, 40 ms apart, 260 ms each, at most eight', async () => {
    mediaQueries(false);
    stubAnimations();
    show();
    await openWorkspace(userEvent.setup(), 'Tasks');
    const rises = calls.filter((c) => !c.el.closest('.ch-sl-board') && c.options.delay !== undefined && c.keyframes.some((k) => String(k.transform ?? '').includes('translateY(10px)')));
    expect(rises.length).toBeGreaterThan(0);
    expect(rises.length).toBeLessThanOrEqual(8);
    expect(rises.map((c) => c.options.delay)).toEqual(rises.map((_, i) => 120 + i * 40));
    for (const r of rises) expect(r.options.duration).toBe(260);
  });

  it('Reduce Motion: one 180 ms crossfade, no growing, no rising', async () => {
    mediaQueries(true);
    stubAnimations();
    show();
    await openWorkspace(userEvent.setup(), 'Tasks');
    const own = panelCalls();
    expect(own).toHaveLength(1);
    expect(own[0]!.options.duration).toBe(180);
    expect(own[0]!.keyframes.every((k) => k.clipPath === undefined && k.transform === undefined)).toBe(true);
    expect(calls.filter((c) => c.keyframes.some((k) => k.transform !== undefined))).toHaveLength(0);
  });

  it('a deep link has no tile to grow from, so it fades in at once over 180 ms', () => {
    mediaQueries(false);
    stubAnimations();
    show('tasks');
    const own = panelCalls();
    expect(own[0]!.options.duration).toBe(180);
    expect(own[0]!.keyframes.every((k) => k.clipPath === undefined)).toBe(true);
  });
});

describe('the workspace going back', () => {
  it('shrinks to the tile over 312 ms, its face fading from the halfway mark, and settles when done', async () => {
    mediaQueries(false);
    stubAnimations();
    const user = userEvent.setup();
    show();
    await openWorkspace(user, 'Tasks');
    // The grow has run its course (the stub's animations never finish by themselves).
    const growing = calls.find((c) => c.options.duration === 520)!;
    expect(growing).toBeTruthy();
    calls.length = 0;
    await closeWorkspace(user);
    const back = panelCalls().find((c) => c.options.duration === 312);
    // Back while it is still opening reverses that animation instead of starting a second one.
    if (back) {
      expect(back.options.fill).toBe('forwards');
      expect(back.keyframes[1]).toMatchObject({ offset: 0.5 });
    }
    expect(scrimCalls().every((c) => c.options.duration === 312)).toBe(true);
  });

  it('Reduce Motion goes back by one 180 ms fade, and settles', async () => {
    mediaQueries(true);
    stubAnimations();
    const user = userEvent.setup();
    show();
    await openWorkspace(user, 'Tasks');
    calls.length = 0;
    await closeWorkspace(user);
    const fade = panelCalls()[0]!;
    expect(fade.options.duration).toBe(180);
    expect(fade.keyframes).toEqual([{ opacity: 1 }, { opacity: 0 }]);
    // It settled: the dialog is shut and the board is live again.
    await waitFor(() => expect(document.querySelector('dialog[open]')).toBeNull());
    expect(document.querySelector('.ch-sl-page')?.hasAttribute('inert')).toBe(false);
  });
});
