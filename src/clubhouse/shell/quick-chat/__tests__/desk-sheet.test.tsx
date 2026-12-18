// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * RD-006 PR 5 (C-7, I-14): on a desk the sheet is 520 wide, only as tall as its fresh start (greeting and a 2 by 2 grid of four
 * starts), and takes the desk's height rule from the first send. The preview's offline and typing states put words in the field.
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
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../../../__tests__/_scan';
import { easeHeight } from '../composer-grow';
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
let desk = true;

beforeEach(() => {
  turn.busy = false;
  turn.id = null;
  desk = true;
  Element.prototype.animate = (() => ({ cancel() {}, finish() {}, commitStyles() {}, finished: Promise.resolve(), onfinish: null, playbackRate: 1 })) as never;
  stubLayout();
  stubViewport(1440);
  window.matchMedia = ((query: string) => ({ matches: !desk && query.includes('max-width'), media: query, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, onchange: null, dispatchEvent: () => false })) as never;
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('the desk sheet', () => {
  it('draws four starts as a grid, and the phone’s three as one card', () => {
    show({ hour: 15, firstName: 'Maya', planOn: true });
    expect(panel().closest('.ch-qcs')?.classList.contains('is-desk')).toBe(true);
    expect(panel().querySelector('.qc-starts')?.classList.contains('is-grid')).toBe(true);
    expect(panel().querySelectorAll('.qc-starts .qc-start')).toHaveLength(4);
    cleanup();
    desk = false;
    show({ hour: 15, firstName: 'Maya', planOn: true });
    expect(panel().querySelector('.qc-starts')?.classList.contains('is-grid')).toBe(false);
    expect(panel().querySelectorAll('.qc-starts .qc-start')).toHaveLength(3);
  });

  it('is marked fresh while it shows the greeting, so its frame is as tall as that', () => {
    show({ hour: 15, firstName: 'Maya' });
    expect(panel().hasAttribute('data-fresh')).toBe(true);
  });

  it('puts the preview’s typed words in the field, and the offline line over it with Send off', () => {
    show({ hour: 15, text: 'Who is slipping this month?', offline: true });
    expect((panel().querySelector('.cmp__t') as HTMLTextAreaElement).value).toBe('Who is slipping this month?');
    expect(panel().querySelector('.qc-offline')?.textContent).toBe('You’re offline. Your words stay here until you’re back.');
    expect(panel().querySelector('.cmp__send')?.classList.contains('off')).toBe(true);
  });
});

describe('the frame’s height', () => {
  const css = readFileSync(join(ROOT, 'styles/quick-chat.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  it('is 520 wide on a desk, as tall as its content while fresh, capped at the desk height rule', () => {
    expect(css).toMatch(/\.ch-qcs\.is-desk \.qc \{ width: min\(520px, calc\(100vw - 28px\)\); \}/);
    expect(css).toMatch(/\.qc\[data-fresh\] \{ height: auto; min-height: 0; max-height: min\(640px, calc\(100dvh - var\(--ch-qc-top, 62px\) - 22px\)\)/);
  });

  it('eases between two heights on the keyboard’s beat, and not under Reduce Motion', () => {
    document.documentElement.style.setProperty('--ch-dur-keyboard-ios', '250ms');
    document.documentElement.style.setProperty('--ch-ease-keyboard', 'cubic-bezier(0.2, 0, 0, 1)');
    const el = document.createElement('div');
    const animate = vi.fn();
    (el as unknown as { animate: typeof animate }).animate = animate;
    easeHeight(el, 300, 640, true);
    expect(animate).not.toHaveBeenCalled();
    easeHeight(el, 300, 640, false);
    expect(animate).toHaveBeenCalledWith([{ height: '300px' }, { height: '640px' }], { duration: 250, easing: 'cubic-bezier(0.2, 0, 0, 1)' });
    document.documentElement.removeAttribute('style');
  });
});
