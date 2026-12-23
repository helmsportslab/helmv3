// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * RD-006 PR 1 (I-1, I-2, I-4): the quick chat sheet meets the iOS app's keyboard. The app keeps the web view at full height
 * (Keyboard resize `ionic`), so `visualViewport` never moves there; CapacitorProvider writes the real height to
 * `--keyboard-height`. The sheet reads that first, lifts the composer until its drawn bottom stands 8 pt above the keys, and
 * follows the property as it changes. Its top is placed when it opens and never again for a keyboard.
 */
vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/sheet-drag', () => ({ sheetSettleHaptic: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
// Today's thread is still being read for the whole test: the starts must show anyway.
vi.mock('../earlier-today', () => ({ readTodayThread: vi.fn(() => new Promise(() => undefined)), isoDay: () => '2026-12-17' }));
vi.mock('../useDictation', () => ({ useDictation: () => ({ available: false, on: false, toggle: () => {} }) }));
const fakeChat = vi.hoisted(() => () => ({
  messages: [],
  status: 'ready',
  error: undefined,
  busy: false,
  conversationId: null,
  context: [],
  addContext: () => {},
  removeContext: () => {},
  send: () => {},
  stop: () => {},
  retry: () => {},
  newConversation: () => {},
  approve: () => {},
  deny: () => {},
}));
vi.mock('@/hooks/coachhelm/useCoachHelmChat', () => ({ useCoachHelmChat: fakeChat }));

import { ClubhouseMarker } from '../../context';
import { QcCtx, type Ctx } from '../qc-context';
import QuickChatSession from '../QuickChatSession';
import { publishedKeyboard } from '../../../lib/published-keyboard';

const root = document.documentElement;
const COACH = 'coach' as const;
const SCREEN = 844;
/** Where the composer rests (layout, no transform), as WebKit reported it on a 390 x 844 phone: 767 to 811. */
const COMPOSER_BOTTOM = 811;

/** jsdom has no layout: the panel stands on the viewport, the composer at its resting place. */
function stubLayout() {
  Object.defineProperty(document.documentElement, 'clientHeight', { configurable: true, value: SCREEN });
  const geometry = (el: HTMLElement) => {
    // The composer's offset is from the panel (717 + the panel's 50 = 767 on the screen).
    if (el.classList.contains('cmp')) return { top: 717, height: 44 };
    if (el.id === 'ch-qc-panel') return { top: 50, height: 786 };
    return null;
  };
  vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) {
    return geometry(this)?.top ?? 0;
  });
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return geometry(this)?.height ?? 0;
  });
  // Only the panel is positioned: every other element's offsets are taken from it, and the panel's from the viewport.
  vi.spyOn(HTMLElement.prototype, 'offsetParent', 'get').mockImplementation(function (this: HTMLElement) {
    return this.id === 'ch-qc-panel' ? null : (document.getElementById('ch-qc-panel') as HTMLElement | null);
  });
}

function stubViewport(width = 390) {
  const vv = Object.assign(new EventTarget(), { width, height: SCREEN, offsetTop: 0, scale: 1 });
  Object.defineProperty(window, 'visualViewport', { configurable: true, value: vv });
  return vv;
}

const ctx = (over: Partial<Ctx> = {}): Ctx => ({
  pathname: '/golf/dashboard/calendar',
  on: true,
  open: true,
  setOpen: () => {},
  toggle: () => {},
  warm: () => {},
  run: { state: 'idle', label: '' },
  setRun: () => {},
  flag: false,
  setFlag: () => {},
  keyRef: { current: null },
  session: null,
  setSession: () => {},
  ...over,
});

function show() {
  const key = document.createElement('span');
  document.body.appendChild(key);
  return render(
    <ClubhouseMarker role={COACH}>
      <QcCtx.Provider value={ctx({ keyRef: { current: key } })}>
        <QuickChatSession open onClose={() => {}} looking={{ label: 'Calendar', playerId: null, playerName: null }} pathname="/golf/dashboard/calendar" />
      </QcCtx.Provider>
    </ClubhouseMarker>,
  );
}
const panel = () => document.getElementById('ch-qc-panel') as HTMLElement;
const lift = () => panel().style.getPropertyValue('--ch-qc-kb');
const tick = () => act(async () => void (await Promise.resolve()));

beforeEach(() => {
  root.style.removeProperty('--keyboard-height');
  // The open and close are Web Animations (useQcMotion); jsdom has none, and finishing at once is all these tests need of them.
  Element.prototype.animate = (() => ({ cancel() {}, finish() {}, commitStyles() {}, finished: Promise.resolve(), onfinish: null, playbackRate: 1 })) as never;
  stubLayout();
  stubViewport();
  // A 390 pt wide phone: the phone layout's query matches.
  window.matchMedia = ((query: string) => ({ matches: query.includes('max-width'), media: query, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, onchange: null, dispatchEvent: () => false })) as never;
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  root.style.removeProperty('--keyboard-height');
});

describe('publishedKeyboard', () => {
  it('reads the height CapacitorProvider writes, 0 when absent, zero or unreadable', () => {
    expect(publishedKeyboard()).toBe(0);
    root.style.setProperty('--keyboard-height', '336px');
    expect(publishedKeyboard()).toBe(336);
    root.style.setProperty('--keyboard-height', '0px');
    expect(publishedKeyboard()).toBe(0);
    root.style.setProperty('--keyboard-height', 'auto');
    expect(publishedKeyboard()).toBe(0);
  });
});

describe('the sheet rides the app keyboard (I-1, I-4)', () => {
  it('lifts the composer until its bottom stands 8 pt above the keyboard, from --keyboard-height alone', async () => {
    root.style.setProperty('--keyboard-height', '336px');
    show();
    await tick();
    // Keys start at 844 - 336 = 508; the composer rests at 811; 811 - (508 - 8) = 311.
    expect(lift()).toBe('311px');
    expect(COMPOSER_BOTTOM - Number.parseFloat(lift())).toBe(SCREEN - 336 - 8);
  });

  it('on the web, a panned visual viewport moves the keys’ top down by its offset (Safari)', async () => {
    const vv = stubViewport();
    vv.offsetTop = 40;
    root.style.setProperty('--keyboard-height', '296px');
    show();
    await tick();
    // The web publishes clientHeight - vv.height = 296. The keys' top is 844 - 296 + 40 = 588, so 811 - (588 - 8) = 231.
    expect(lift()).toBe('231px');
  });

  it('follows the property as the keyboard comes and goes, and the visual viewport never has to move', async () => {
    show();
    await tick();
    expect(lift()).toBe('0px');
    await act(async () => {
      root.style.setProperty('--keyboard-height', '336px');
    });
    expect(lift()).toBe('311px');
    // A taller keyboard (a predictive bar) re-measures.
    await act(async () => {
      root.style.setProperty('--keyboard-height', '372px');
    });
    expect(lift()).toBe('347px');
    await act(async () => {
      root.style.setProperty('--keyboard-height', '0px');
    });
    expect(lift()).toBe('0px');
  });

  it('on the web, with no published height, the visual viewport still carries it', async () => {
    const vv = stubViewport();
    show();
    await tick();
    expect(lift()).toBe('0px');
    // Safari shrank the visual viewport by a 336 pt keyboard: the panel's bottom (836) is 336 + 8 below its new bottom (508).
    vv.height = SCREEN - 336;
    await act(async () => {
      vv.dispatchEvent(new Event('resize'));
    });
    expect(lift()).toBe(`${836 - (SCREEN - 336) + 8}px`);
  });

  it('marks the sheet keyboard-aware, so the app does not also scroll the field to the screen’s centre', () => {
    show();
    expect(panel()).toHaveAttribute('data-fw-keyboard-aware');
  });

  it('places the sheet’s top once, when it opens, and not again for a keyboard that moves the viewport (I-4)', async () => {
    const vv = stubViewport();
    const set = vi.spyOn(CSSStyleDeclaration.prototype, 'setProperty');
    show();
    await tick();
    const placed = () => set.mock.calls.filter(([name]) => name === '--ch-qc-top').length;
    const afterOpen = placed();
    expect(afterOpen).toBeGreaterThan(0);
    vv.height = SCREEN - 336;
    vv.offsetTop = 40;
    await act(async () => {
      vv.dispatchEvent(new Event('resize'));
      vv.dispatchEvent(new Event('scroll'));
    });
    expect(placed()).toBe(afterOpen);
    // A turned phone changes the width: that is the one thing that places it anew.
    vv.width = 844;
    await act(async () => {
      vv.dispatchEvent(new Event('resize'));
    });
    expect(placed()).toBeGreaterThan(afterOpen);
  });
});

describe('the starts show at once (I-2)', () => {
  it('in the first render, while today’s thread is still being read, with the composer', () => {
    show();
    const starts = document.querySelector('.qc-starts');
    expect(starts).not.toBeNull();
    expect(starts!.querySelectorAll('button.qc-start').length).toBeGreaterThanOrEqual(3);
    // No late-fade mark: they are not arriving late, so a re-render must not make them blink.
    expect(starts).not.toHaveAttribute('data-late');
    expect(document.querySelector('textarea.cmp__t')).not.toBeNull();
  });
});
