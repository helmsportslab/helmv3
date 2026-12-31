// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The quick chat's own wires: what each key in the sheet sends, stops or opens, and that nothing typed is lost or sent twice.
 */
vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/sheet-drag', () => ({ sheetSettleHaptic: vi.fn() }));
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));
// Today's thread is still being read for the whole test: the starts must show anyway.
vi.mock('../earlier-today', () => ({ readTodayThread: vi.fn(() => new Promise(() => undefined)), isoDay: () => '2026-12-17' }));
vi.mock('../useDictation', () => ({ useDictation: () => ({ available: false, on: false, toggle: () => {} }) }));
const turn = vi.hoisted(() => ({ busy: false, id: null as string | null }));
const sent = vi.hoisted(() => ({ send: vi.fn(), stop: vi.fn(), newConversation: vi.fn() }));
const fakeChat = vi.hoisted(() => () => ({
  messages: [],
  status: 'ready',
  error: undefined,
  busy: turn.busy,
  conversationId: turn.id,
  context: [],
  addContext: () => {},
  removeContext: () => {},
  send: sent.send,
  stop: sent.stop,
  retry: () => {},
  newConversation: sent.newConversation,
  approve: () => {},
  deny: () => {},
}));
vi.mock('@/hooks/coachhelm/useCoachHelmChat', () => ({ useCoachHelmChat: fakeChat }));

import { ClubhouseMarker } from '../../context';
import { QcCtx, type Ctx } from '../qc-context';
import QuickChatSession, { inertOthers } from '../QuickChatSession';
import { QcSeam, type QcSeamValue } from '../qc-seam';
import { GolfUserProvider } from '../../../../contexts/golf-user-context';

const COACH = 'coach' as const;
const onClose = vi.fn();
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
        <QuickChatSession open onClose={onClose} looking={{ label: 'Calendar', playerId: null, playerName: null }} pathname="/golf/dashboard/calendar" />
      </QcCtx.Provider>
      </GolfUserWrap>
      </QcSeam.Provider>
    </ClubhouseMarker>,
  );
}
const field = () => screen.getByRole('textbox', { name: 'Ask CoachHelm' }) as HTMLTextAreaElement;
const panel = () => document.getElementById('ch-qc-panel') as HTMLElement;
let desk = true;

beforeEach(() => {
  turn.busy = false;
  turn.id = null;
  vi.clearAllMocks();
  onClose.mockClear();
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

const seam = { hour: 15, firstName: 'Maya', planOn: true };

describe('the quick chat’s wires', () => {
  it('sends the words once and empties the field, by the key and by a second tap', () => {
    show(seam);
    fireEvent.change(field(), { target: { value: '  Who is slipping?  ' } });
    const key = screen.getByRole('button', { name: 'Send' });
    fireEvent.click(key);
    fireEvent.click(key);
    expect(sent.send).toHaveBeenCalledTimes(1);
    expect(sent.send).toHaveBeenCalledWith('Who is slipping?');
    expect(field().value).toBe('');
  });

  it('a suggested question sends itself and leaves half-typed words in the field', () => {
    show(seam);
    fireEvent.change(field(), { target: { value: 'Remind me to' } });
    fireEvent.click(panel().querySelector('.qc-start') as HTMLElement);
    expect(sent.send).toHaveBeenCalledTimes(1);
    expect(field().value).toBe('Remind me to');
  });

  it.each([['desktop', true], ['phone', false]])('offline, nothing leaves and the words stay (%s)', (_size, wide) => {
    desk = wide;
    show({ ...seam, offline: true });
    fireEvent.change(field(), { target: { value: 'Add a practice' } });
    fireEvent.keyDown(field(), { key: 'Enter' });
    expect(sent.send).not.toHaveBeenCalled();
    expect(field().value).toBe('Add a practice');
  });

  it('while an answer is on its way the key is Stop, and with no chat yet New chat is off', () => {
    turn.busy = true;
    show(seam);
    expect(screen.queryByRole('button', { name: 'Send' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
    expect(sent.stop).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'New chat' })).toHaveProperty('disabled', true);
  });

  it('a chart’s "Ask about this" puts its words in the field, after any already there, and sends nothing', () => {
    show(seam);
    const fill = (words: string) => act(() => void window.dispatchEvent(new CustomEvent('ch-ask-fill', { detail: words })));
    fill('What about hole 7?');
    expect(field().value).toBe('What about hole 7?');
    fill('And hole 9?');
    expect(field().value).toBe('What about hole 7? And hole 9?');
    expect(sent.send).not.toHaveBeenCalled();
  });

  it('Open in Ask carries the conversation, and with none opens the new chat', () => {
    turn.id = 'c-1';
    show(seam);
    act(() => screen.getByRole('button', { name: /Open in Ask/ }).click());
    expect(onClose).toHaveBeenCalledTimes(1);
    expect([...router.push.mock.calls, ...router.replace.mock.calls].flat()[0]).toBe('/golf/dashboard/coachhelm?view=ask&c=c-1');
    cleanup();
    vi.clearAllMocks();
    turn.id = null;
    show(seam);
    act(() => screen.getByRole('button', { name: /Open in Ask/ }).click());
    expect([...router.push.mock.calls, ...router.replace.mock.calls].flat()[0]).toBe('/golf/dashboard/coachhelm?view=ask');
  });
});

/** Full check, 31 Dec 2026: a coach's first question from the quick chat asked for permission in a pop-up that took no tap. */
describe('what the quick chat puts out of reach', () => {
  it('the page behind, never a pop-up or a toast over the chat', () => {
    document.body.innerHTML = '<div class="ch-root"><div id="app"></div><dialog id="allow"></dialog><div class="ch-toasts" id="toasts"></div><div id="chat"></div></div>';
    const el = (id: string) => document.getElementById(id) as HTMLElement;
    const release = inertOthers([el('chat')]);
    expect(el('app').inert).toBe(true);
    expect(el('allow').inert).toBeFalsy();
    expect(el('toasts').inert).toBeFalsy();
    release();
    expect(el('app').inert).toBe(false);
    document.body.innerHTML = '';
  });

  it('Escape with the + menu open closes the menu, then the chat', () => {
    show(seam);
    const plus = screen.getByRole('button', { name: 'Add to your question' });
    fireEvent.click(plus);
    expect(plus.getAttribute('aria-expanded')).toBe('true');
    fireEvent.keyDown(field(), { key: 'Escape' });
    expect(plus.getAttribute('aria-expanded')).toBe('false');
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(field(), { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
