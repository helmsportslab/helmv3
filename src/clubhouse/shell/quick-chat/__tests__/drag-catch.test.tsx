// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * ALL-C18: the sheet let go short of a close springs back to rest. A finger that catches it on the way starts from where it
 * is; it used to start from rest, so the sheet jumped up under the finger.
 */
vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/use-phone', async (orig) => ({ ...(await orig<object>()), useChPhone: () => true }));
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

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

Element.prototype.animate = (() => ({ cancel() {}, finish() {}, commitStyles() {}, finished: new Promise(() => undefined) })) as never;

describe('a drag that catches the sheet on its way back', () => {
  it('a sheet 80 px down as the finger takes it goes on from 80', () => {
    const key = document.createElement('span');
    document.body.appendChild(key);
    render(
      // eslint-disable-next-line jsx-a11y/aria-role -- role is a component prop, not an ARIA role
      <ClubhouseMarker role="coach">
        <QcCtx.Provider value={ctx({ keyRef: { current: key } })}>
          <QuickChatSession open onClose={() => {}} looking={{ label: 'Calendar', playerId: null, playerName: null }} pathname="/golf/dashboard/calendar" />
        </QcCtx.Provider>
      </ClubhouseMarker>,
    );
    const panel = document.getElementById('ch-qc-panel')!;
    const handle = panel.querySelector<HTMLElement>('[data-qc-drag]')!;
    const real = window.getComputedStyle.bind(window);
    vi.spyOn(window, 'getComputedStyle').mockImplementation((node, pseudo) =>
      node === panel ? ({ transform: 'matrix(1, 0, 0, 1, 0, 80)', translate: 'none', opacity: '1' } as CSSStyleDeclaration) : real(node, pseudo),
    );
    fireEvent.pointerDown(handle, { pointerId: 1, clientY: 300 });
    // The first 10 px only tell a drag from a tap.
    fireEvent.pointerMove(handle, { pointerId: 1, clientY: 310 });
    expect(panel.style.transform).toBe('translateY(80px)');
    fireEvent.pointerMove(handle, { pointerId: 1, clientY: 290 });
    expect(panel.style.transform).toBe('translateY(60px)');
  });
});
