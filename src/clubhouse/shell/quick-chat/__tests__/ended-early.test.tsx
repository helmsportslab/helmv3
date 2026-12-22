// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Quick chat draws its thread with Ask's own (SPEC Moment 10), so an answer that ended early reads the same in both: one that was
 * stopped, one whose line dropped, and a question nobody is answering. What is tested here is that the panel hands the thread what
 * it needs to say so.
 */
vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/sheet-drag', () => ({ sheetSettleHaptic: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock('../earlier-today', () => ({ readTodayThread: vi.fn(() => new Promise(() => undefined)), isoDay: () => '2026-12-22' }));
vi.mock('../useDictation', () => ({ useDictation: () => ({ available: false, on: false, toggle: () => {} }) }));
const chat = vi.hoisted(() => ({ now: {} as Record<string, unknown>, stop: vi.fn(), retry: vi.fn() }));
vi.mock('@/hooks/coachhelm/useCoachHelmChat', () => ({
  useCoachHelmChat: () => ({
    messages: [],
    status: 'ready',
    error: undefined,
    phase: null,
    busy: false,
    conversationId: 'c1',
    context: [],
    addContext: () => {},
    removeContext: () => {},
    send: () => {},
    stop: chat.stop,
    retry: chat.retry,
    newConversation: () => {},
    approve: () => {},
    deny: () => {},
    ...chat.now,
  }),
}));

import { CHAT_ERROR_DID_NOT_FINISH } from '../../../data/coachhelm-chat-error';
import { TURN_TIMING } from '../../../screens/coachhelm/chat/turn-timing';
import { ClubhouseMarker } from '../../context';
import { QcCtx, type Ctx } from '../qc-context';
import QuickChatSession from '../QuickChatSession';

type Part = Record<string, unknown>;
const said = (id: string, role: 'user' | 'assistant', parts: Part[]) => ({ id, role, parts });
const QUESTION = said('u1', 'user', [{ type: 'text', text: 'How is Cole putting?' }]);
const HALF = 'Cole is losing it from outside 30 feet. From inside';
const META = { type: 'data-turn-meta', id: 'turn-meta', data: { started_at: '2026-12-22T15:00:00.000Z', duration_ms: 4200, reads: 0 } };
const STOPPED = { type: 'data-turn-incomplete', id: 'turn-verdict', data: { note: 'Stopped before it finished.' } };

const ctx = (): Ctx => ({ pathname: '/golf/dashboard', on: true, open: true, setOpen: () => {}, toggle: () => {}, warm: () => {}, run: { state: 'idle', label: '' }, setRun: () => {}, flag: false, setFlag: () => {}, keyRef: { current: document.createElement('span') }, session: { conversationId: 'c1' } as never, setSession: () => {} });
const show = (now: Record<string, unknown>) => {
  chat.now = now;
  return render(
    // eslint-disable-next-line jsx-a11y/aria-role -- role is a component prop, not an ARIA role
    <ClubhouseMarker role="coach">
      <QcCtx.Provider value={ctx()}>
        <QuickChatSession open onClose={() => {}} looking={{ label: 'Home', playerId: null, playerName: null }} pathname="/golf/dashboard" />
      </QcCtx.Provider>
    </ClubhouseMarker>,
  );
};
const panel = () => document.getElementById('ch-qc-panel')!;
const times = (words: string) => panel().textContent!.split(words).length - 1;

beforeEach(() => {
  chat.stop.mockClear();
  chat.retry.mockClear();
  Element.prototype.animate = (() => ({ cancel() {}, finish() {}, commitStyles() {}, finished: Promise.resolve(), onfinish: null, playbackRate: 1 })) as never;
  window.matchMedia = ((query: string) => ({ matches: query.includes('max-width'), media: query, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, onchange: null, dispatchEvent: () => false })) as never;
});
afterEach(cleanup);

describe('the Latest key, in quick chat', () => {
  it('is hung on the panel, above the message box, and not inside the body it scrolls', async () => {
    const tall = vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockReturnValue(1400);
    const real = window.getComputedStyle.bind(window);
    vi.spyOn(window, 'getComputedStyle').mockImplementation(((el: Element, pseudo?: string | null) => (el.classList.contains('qc__body') ? new Proxy(real(el, pseudo), { get: (t, k) => (k === 'overflowY' ? 'auto' : Reflect.get(t, k)) }) : real(el, pseudo))) as never);
    try {
      show({ messages: [QUESTION, said('a1', 'assistant', [{ type: 'text', text: HALF }, META])] });
      // It opens on its newest words; the coach goes back up.
      const body = panel().querySelector('.qc__body')!;
      body.scrollTop = 0;
      act(() => { body.dispatchEvent(new Event('scroll')); });
      const strip = (await screen.findByRole('button', { name: 'Jump to the latest' })).parentElement!;
      expect(strip.className).toBe('ch-ak-jumpw');
      expect(strip.parentElement).toBe(panel());
    } finally {
      tall.mockRestore();
      vi.restoreAllMocks();
    }
  });
});

describe('an answer that ended early, in quick chat', () => {
  it('its line dropped: the words stay, and the thread says the rest is being fetched', async () => {
    show({ messages: [QUESTION, said('a1', 'assistant', [{ type: 'text', text: HALF }])], busy: true, status: 'submitted', phase: 'rejoining' });
    await waitFor(() => expect(panel().querySelector('.ch-ak-rejoin')?.textContent).toBe('Getting the rest of your answer'), { timeout: TURN_TIMING.readHold + 1000 });
    expect(panel().textContent).toContain('Cole is losing it from outside 30 feet.');
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
    expect(chat.stop).toHaveBeenCalledTimes(1);
  });

  it('it was stopped: the words stay, one line says so, and Try again asks again', () => {
    show({ messages: [QUESTION, said('a1', 'assistant', [{ type: 'text', text: HALF }, META, STOPPED])] });
    expect(panel().textContent).toContain('Cole is losing it from outside 30 feet.');
    expect(times('Stopped')).toBe(1);
    act(() => screen.getByRole('button', { name: 'Try again' }).click());
    expect(chat.retry).toHaveBeenCalledTimes(1);
  });

  it('a question nobody is answering is not an idle thread: it says the answer didn’t finish, with Try again', () => {
    show({ messages: [QUESTION] });
    expect(panel().textContent).toContain(CHAT_ERROR_DID_NOT_FINISH.message);
    act(() => screen.getByRole('button', { name: 'Try again' }).click());
    expect(chat.retry).toHaveBeenCalledTimes(1);
  });

  it('nor is it said while the answer is on its way', () => {
    show({ messages: [QUESTION], busy: true, status: 'submitted' });
    expect(panel().textContent).not.toContain(CHAT_ERROR_DID_NOT_FINISH.message);
  });
});
