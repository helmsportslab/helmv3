// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * RD-006 PR 3 (C-5, C-6): a fresh sheet opens on a greeting (time of day and the coach's first name, the app's one greeting),
 * "What should we look at?", then today's starts, and the placeholder says what to ask. With no name the greeting drops it.
 */
vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/sheet-drag', () => ({ sheetSettleHaptic: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
// Today's thread is still being read for the whole test: the starts must show anyway.
vi.mock('../earlier-today', () => ({ readTodayThread: vi.fn(() => new Promise(() => undefined)), isoDay: () => '2026-12-17' }));
vi.mock('../useDictation', () => ({ useDictation: () => ({ available: false, on: false, toggle: () => {} }) }));
const turn = vi.hoisted(() => ({ busy: false, id: null as string | null }));
const fakeChat = vi.hoisted(() => () => ({
  messages: [],
  status: 'ready',
  error: undefined,
  busy: turn.busy,
  conversationId: turn.id,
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
import { QcSeam, type QcSeamValue } from '../qc-seam';
import { GolfUserProvider } from '../../../../contexts/golf-user-context';

const COACH = 'coach' as const;
const SCREEN = 844;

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

function GolfUserWrap({ name, children }: { name: string | null; children: React.ReactNode }) {
  if (name === null) return <>{children}</>;
  return (
    <GolfUserProvider userData={{ role: 'coach', userId: 'u1', name, teamId: 't1' }}>{children}</GolfUserProvider>
  );
}

function show(seam: QcSeamValue | null = null, name: string | null = null) {
  const key = document.createElement('span');
  document.body.appendChild(key);
  return render(
    <ClubhouseMarker role={COACH}>
      <QcSeam.Provider value={seam}>
      <GolfUserWrap name={name}>
      <QcCtx.Provider value={ctx({ keyRef: { current: key }, session: turn.id ? ({ conversationId: turn.id } as never) : null })}>
        <QuickChatSession open onClose={() => {}} looking={{ label: 'Calendar', playerId: null, playerName: null }} pathname="/golf/dashboard/calendar" />
      </QcCtx.Provider>
      </GolfUserWrap>
      </QcSeam.Provider>
    </ClubhouseMarker>,
  );
}
const panel = () => document.getElementById('ch-qc-panel') as HTMLElement;

beforeEach(() => {
  turn.busy = false;
  turn.id = null;
  Element.prototype.animate = (() => ({ cancel() {}, finish() {}, commitStyles() {}, finished: Promise.resolve(), onfinish: null, playbackRate: 1 })) as never;
  stubLayout();
  stubViewport();
  window.matchMedia = ((query: string) => ({ matches: query.includes('max-width'), media: query, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, onchange: null, dispatchEvent: () => false })) as never;
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const hi = () => panel().querySelector('.qc-hi')?.textContent ?? null;

beforeEach(() => {
  turn.busy = false;
  turn.id = null;
  Element.prototype.animate = (() => ({ cancel() {}, finish() {}, commitStyles() {}, finished: Promise.resolve(), onfinish: null, playbackRate: 1 })) as never;
  stubLayout();
  stubViewport();
  window.matchMedia = ((query: string) => ({ matches: query.includes('max-width'), media: query, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, onchange: null, dispatchEvent: () => false })) as never;
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('the fresh sheet', () => {
  it('greets by time of day and first name, then asks what to look at', () => {
    show({ hour: 15, firstName: 'Maya' });
    expect(hi()).toBe('Good afternoon, Maya. What should we look at?');
  });

  it('takes the name from the signed-in coach when there is no seam: the first word of the name', () => {
    show({ hour: 9 }, 'Maya Chen');
    expect(hi()).toBe('Good morning, Maya. What should we look at?');
  });

  it('drops the name when there is none, and still says Good evening after 10 pm (never Welcome back)', () => {
    show({ hour: 15 });
    expect(hi()).toBe('Good afternoon. What should we look at?');
    cleanup();
    show({ hour: 23 }, 'Maya Chen');
    expect(hi()).toBe('Good evening, Maya. What should we look at?');
  });

  it('shows the starts under the greeting in the first frame, with today’s thread still being read', () => {
    show({ hour: 15, firstName: 'Maya' });
    const items = panel().querySelectorAll('.qc-starts .qc-start');
    expect(items.length).toBeGreaterThan(0);
    const order = Array.from(panel().querySelectorAll('.qc-hi, .qc-starts')).map((n) => n.className);
    expect(order).toEqual(['qc-hi', 'qc-starts']);
  });

  it('asks "Ask about your team" in the composer while fresh', () => {
    show({ hour: 15 });
    expect((panel().querySelector('.cmp__t') as HTMLTextAreaElement).placeholder).toBe('Ask about your team');
  });
});
