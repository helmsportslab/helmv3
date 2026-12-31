import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LazyMotion, domAnimation } from 'motion/react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { UIMessage } from 'ai';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import './dialog-polyfill';

/**
 * Ask CoachHelm (P013 Ask sub-tab): the frame, found by its numbers in docs/clubhouse/catalog/coachhelm.md: the sub-tab
 * strip, the new-chat page, the composer, History (the panel and the phone drawer), the container's wiring and the states
 * that stand in for the thread. The conversation's own pieces (answers, evidence, action cards) are tested with them.
 */

const hapticSpy = vi.hoisted(() => vi.fn());
vi.mock('../shell/section-menu-state', async (real) => ({
  ...(await real<typeof import('../shell/section-menu-state')>()),
  useSectionMenuBack: (label: string) => {
    menuBack.current = label;
  },
}));
vi.mock('../lib/haptics', () => ({ haptic: hapticSpy }));
vi.mock('../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/golf/dashboard/coachhelm' }));
const phoneState = vi.hoisted(() => ({ on: false }));
vi.mock('../lib/use-phone', () => ({ useChPhone: () => phoneState.on, CH_PHONE_QUERY: '(max-width: 820px), (max-height: 500px) and (pointer: coarse)' }));
// The conversation pieces are B's; here they are stand-ins that show what the frame hands them.
const crash = vi.hoisted(() => ({ on: false }));
vi.mock('../screens/coachhelm/chat/Thread', () => ({
  AskThread: (p: { queued?: readonly string[]; error: unknown; offline: boolean; phone: boolean; messages: UIMessage[]; onRetry: () => void; onNewChat: () => void; onSend: (t: string) => void; onApprove: (id: string) => void; onOpenEvidence: (f: unknown) => void; onArtifact: (a: unknown) => void }) => {
    if (crash.on) throw new Error('the thread crashed');
    return (
    <div data-testid="thread">
      <pre data-testid="thread-props">{JSON.stringify({ error: p.error, offline: p.offline, phone: p.phone, count: p.messages.length })}</pre>
      {p.queued?.map((q) => <p key={q} data-ch-queued="">{q}</p>)}
      <button type="button" onClick={p.onRetry}>
        stub retry
      </button>
      <button type="button" onClick={p.onNewChat}>
        stub new chat
      </button>
      <button type="button" onClick={() => p.onSend('A follow-up')}>
        stub follow-up
      </button>
      <button type="button" onClick={() => p.onApprove('approval-1')}>
        stub approve
      </button>
      <button type="button" onClick={() => p.onOpenEvidence({ messageId: 'a2', key: 'k', label: 'Jonah Okafor', playerId: 'p-jonah' })}>
        stub evidence
      </button>
      <button type="button" onClick={() => p.onArtifact({ id: 'a1', kind: 'player_report', title: 'Eli, October', versions: [{ id: 'v1', at: '', body: 'Words' }] })}>
        stub draft
      </button>
    </div>
    );
  },
}));
vi.mock('../screens/coachhelm/chat/EvidencePanel', () => ({
  AskEvidencePanel: (p: { focus: { label: string }; phone: boolean; onClose: () => void; open?: boolean }) => (
    <div data-testid="evidence" data-phone={String(p.phone)} data-open={String(p.open ?? true)}>
      {p.focus.label}
      <button type="button" onClick={p.onClose}>
        stub close evidence
      </button>
    </div>
  ),
}));

import type { UseCoachHelmChatOptions, UseCoachHelmChatResult } from '@/hooks/coachhelm/useCoachHelmChat';
import type { ChAskData, ChAskLoad } from '../data/coachhelm-chat-shape';
import { Ask, type ChAskChat } from '../screens/coachhelm/chat/Ask';
import { AskSkeleton } from '../screens/coachhelm/chat/AskSkeleton';
import { COACHHELM_HREF, CoachHelmTabs, type CoachHelmView } from '../screens/coachhelm/chat/SubTabs';
import { underSwitch } from '../screens/coachhelm/__tests__/under-switch';
import { useViewSwitch } from '../screens/coachhelm/use-view-switch';
import { PhoneChromeProvider, usePhoneChromeState } from '../shell/phone-chrome';
import { ClubhouseMarker } from '../shell/context';
import { ToastProvider } from '../ui/Toast';
import { ASK_NOW, PREVIEW_ASK_DATA, PREVIEW_ASK_NOROUNDS } from '../preview/fixtures-ask';
import { ASK_MSGS_ACTION, ASK_MSGS_ANSWER } from '../preview/fixtures-ask-thread';

/** A chat's link by its title: the row also says when the chat was last used. */
const chatNamed = (title: string) => new RegExp(`^${title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`);

const code = (c: string) => document.querySelector(`[data-ch-code="${c}"]`);

/** What the conversation hook would return, with spies on everything the frame can ask of it. */
function fakeChat(state: { messages?: UIMessage[]; busy?: boolean; error?: unknown } = {}) {
  const calls = { send: vi.fn(), stop: vi.fn(), retry: vi.fn(), newConversation: vi.fn(), approve: vi.fn(), deny: vi.fn() };
  const seen: { options?: UseCoachHelmChatOptions } = {};
  const hook = ((options: UseCoachHelmChatOptions = {}): UseCoachHelmChatResult => {
    seen.options = options;
    return {
      messages: options.initialMessages ?? state.messages ?? [],
      status: state.error ? 'error' : state.busy ? 'streaming' : 'ready',
      error: state.error as Error | undefined,
      busy: state.busy ?? false,
      conversationId: null,
      context: [],
      addContext: () => {},
      removeContext: () => {},
      ...calls,
    };
  }) as ChAskChat;
  return { hook, calls, seen };
}
type Fake = ReturnType<typeof fakeChat>;

/** The phone shell's state, so a test can see whether the tab bar is hidden. */
function Probe() {
  const { noTabs } = usePhoneChromeState();
  return <output data-testid="probe" data-notabs={String(noTabs)} />;
}
function SlotHost() {
  const { setSlot } = usePhoneChromeState();
  return <div ref={setSlot} data-testid="phone-top" />;
}
const ready = (over: Partial<ChAskData> = {}): ChAskLoad => ({ status: 'ready', data: { ...PREVIEW_ASK_DATA, ...over } });
const tree = (load: ChAskLoad, chat: Fake, initial?: Parameters<typeof Ask>[0]['initial']) => (
  <LazyMotion features={domAnimation}>
    <ToastProvider>
      <PhoneChromeProvider>
        {/* eslint-disable-next-line jsx-a11y/aria-role -- role is a component prop, not an ARIA role */}
        <ClubhouseMarker role="coach">
          <div className="ch-root" data-ui="clubhouse">
            <SlotHost />
            <Probe />
            <Ask load={load} chat={chat.hook} initial={initial} />
          </div>
        </ClubhouseMarker>
      </PhoneChromeProvider>
    </ToastProvider>
  </LazyMotion>
);
/** Ask as the route composes it: under the coach's one switch, mounted above the view (SwitchFrame; N13C-67, production audit 2026-11-15 P1-7). */
/** The label Ask registered for the menu's Back row (the menu itself is the shell's, not rendered here). */
const menuBack = { current: null as string | null };
const showUnderSwitch = (load: ChAskLoad = ready(), chat: Fake = fakeChat()) =>
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        {/* eslint-disable-next-line jsx-a11y/aria-role -- role is a component prop, not an ARIA role */}
        <ClubhouseMarker role="coach">
          <div className="ch-root" data-ui="clubhouse">
            {underSwitch('ask', <Ask load={load} chat={chat.hook} />, 'coach')}
          </div>
        </ClubhouseMarker>
      </ToastProvider>
    </LazyMotion>,
  );
function show(load: ChAskLoad = ready(), chat: Fake = fakeChat(), initial?: Parameters<typeof Ask>[0]['initial']) {
  const view = render(tree(load, chat, initial));
  return { ...view, chat, rerenderWith: (l: ChAskLoad, c: Fake = chat) => view.rerender(tree(l, c, initial)) };
}
const box = () => screen.getByRole('textbox') as HTMLTextAreaElement;
/** The mention picker (cmdk) and its rows' names (the coin beside a name is aria-hidden, so it is left out). */
const picker = () => screen.getByRole('listbox', { name: 'Mention a player or stat' });
const optionNames = (list: HTMLElement) => within(list).getAllByRole('option').map((o) => o.querySelector('.ch-ask-pick__name')?.textContent ?? o.textContent);
const groupNames = (list: HTMLElement, group: string) => optionNames(within(list).getByRole('group', { name: group }));

// jsdom has no scrollIntoView; cmdk brings its highlighted row into view with it.
beforeAll(() => {
  Object.defineProperty(Element.prototype, 'scrollIntoView', { value: vi.fn(), configurable: true, writable: true });
});
afterAll(() => {
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
});

let fine = true;
const setOnline = (on: boolean) => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => on });
const replaceState = vi.spyOn(window.history, 'replaceState');

beforeEach(() => {
  phoneState.on = false;
  fine = true;
  setOnline(true);
  hapticSpy.mockClear();
  router.push.mockClear();
  router.refresh.mockClear();
  replaceState.mockClear();
  vi.mocked(window.matchMedia).mockImplementation(
    (query: string) =>
      ({ matches: query.includes('pointer: fine') ? fine : false, media: query, onchange: null, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn() }) as unknown as MediaQueryList,
  );
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

/** The strip as its owners (the Board, Ask) draw it: controlled by `useViewSwitch`, which is what makes a tap a route change. */
function Strip({ at }: { at: CoachHelmView }) {
  const sw = useViewSwitch<CoachHelmView>(at, (v) => COACHHELM_HREF[v]);
  return (
    <main aria-busy={sw.pending || undefined}>
      <CoachHelmTabs active={sw.shown} onGo={sw.go} />
    </main>
  );
}

describe('CH-13923 the sub-tab strip', () => {
  it('draws Board and Ask as one radiogroup with Ask on, and Board is a route change with the select haptic', async () => {
    render(
      <LazyMotion features={domAnimation}>
        <div className="ch-root" data-ui="clubhouse">
          <Strip at="ask" />
        </div>
      </LazyMotion>,
    );
    const group = screen.getByRole('radiogroup', { name: 'CoachHelm view' });
    expect(within(group).getByRole('radio', { name: 'Ask' })).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(within(group).getByRole('radio', { name: 'Board' }));
    expect(router.push).toHaveBeenCalledWith('/golf/dashboard/coachhelm');
    expect(hapticSpy).toHaveBeenCalledWith('select');
    cleanup();
    render(
      <LazyMotion features={domAnimation}>
        <div className="ch-root" data-ui="clubhouse">
          <Strip at="board" />
        </div>
      </LazyMotion>,
    );
    await userEvent.click(screen.getByRole('radio', { name: 'Ask' }));
    expect(router.push).toHaveBeenLastCalledWith('/golf/dashboard/coachhelm?view=ask');
  });

  it('a tap moves the strip at once and marks the page busy until the other view is on screen (the page stays, nothing blanks)', async () => {
    router.push.mockImplementationOnce(() => new Promise(() => {}));
    try {
      render(
        <LazyMotion features={domAnimation}>
          <div className="ch-root" data-ui="clubhouse">
            <Strip at="board" />
          </div>
        </LazyMotion>,
      );
      const main = document.querySelector('main')!;
      expect(main.hasAttribute('aria-busy')).toBe(false);
      await userEvent.click(screen.getByRole('radio', { name: 'Ask' }));
      await waitFor(() => expect(main.getAttribute('aria-busy')).toBe('true'));
      expect(screen.getByRole('radio', { name: 'Ask' })).toHaveAttribute('aria-checked', 'true');
      expect(screen.getByRole('radio', { name: 'Board' })).toHaveAttribute('aria-checked', 'false');
    } finally {
      router.push.mockReset();
    }
  });

  it('is the route’s switch above the chat, and the top bar carries no team label (desktop); the phone’s way back is the menu’s first row (N13C-67)', () => {
    // The chat no longer draws a switch of its own: the route's one switch stands above every view in the same place.
    show();
    expect(code('CH-13923')).toBeNull();
    cleanup();
    showUnderSwitch();
    expect(code('CH-13923')).not.toBeNull();
    expect(document.querySelector('.ch-topbar__dslot')?.textContent).not.toContain('Finley University');
    cleanup();
    phoneState.on = true;
    showUnderSwitch();
    // On the phone the bar has no switch and no back arrow: the way back is the menu's first row (RD-010, 23 Dec 2026).
    expect(code('CH-13923')).toBeNull();
    expect(document.querySelector('.ch-pbar__back')).toBeNull();
    expect(menuBack.current).toBe('Back to Team');
  });
});

describe('the composer', () => {
  it('Enter sends on a fine pointer, with the press haptic, and the box empties; Shift+Enter is a new line', async () => {
    const { chat } = show();
    await userEvent.type(box(), 'How is the team putting?{Enter}');
    expect(chat.calls.send).toHaveBeenCalledWith('How is the team putting?');
    expect(hapticSpy).toHaveBeenCalledWith('press');
    expect(box().value).toBe('');
    await userEvent.type(box(), 'line one{Shift>}{Enter}{/Shift}line two');
    expect(box().value).toBe('line one\nline two');
    expect(chat.calls.send).toHaveBeenCalledTimes(1);
  });

  it('Enter that picks a character in an IME composition is left alone', () => {
    const { chat } = show();
    fireEvent.change(box(), { target: { value: 'にほん' } });
    fireEvent.keyDown(box(), { key: 'Enter', isComposing: true });
    expect(chat.calls.send).not.toHaveBeenCalled();
    expect(box().value).toBe('にほん');
  });

  it('on a phone the blue send key sends: Enter does what its label says (MOB-ASK)', async () => {
    fine = false;
    const { chat } = show();
    await userEvent.type(box(), 'Hello{Enter}');
    expect(chat.calls.send).toHaveBeenCalledTimes(1);
    expect(box().value).toBe('');
  });

  it('Send is off until there is text', async () => {
    show();
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
    await userEvent.type(box(), 'x');
    expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled();
  });

  it('the plus menu has the seven starters; a starter seeds the text and never sends', async () => {
    const { chat } = show();
    await userEvent.click(screen.getByRole('button', { name: 'Add to your question' }));
    const items = within(screen.getByRole('menu', { name: 'Add to your question' })).getAllByRole('menuitem');
    expect(items.map((i) => i.textContent)).toEqual(['Ask about a player', 'Compare players', 'Choose dates', 'Ask for a weekly practice', 'Ask for a focus area', 'Ask for a task', 'Ask for a team update']);
    await userEvent.click(screen.getByRole('menuitem', { name: 'Ask for a focus area' }));
    expect(box().value).toBe('Create a focus area for ');
    expect(chat.calls.send).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Add to your question' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Ask for a task' }));
    expect(box().value).toBe('Create a focus area for Assign a task to ');
    expect(chat.calls.send).not.toHaveBeenCalled();
  });

  it('Choose dates opens the dates in the same place, and the pick is typed into the question', async () => {
    const { chat } = show();
    await userEvent.click(screen.getByRole('button', { name: 'Add to your question' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Choose dates' }));
    await userEvent.click(within(await screen.findByRole('menu', { name: 'Dates for your question' })).getByRole('menuitem', { name: 'Last 7 days' }));
    expect(box().value).toBe('Over the last 7 days, ');
    expect(chat.calls.send).not.toHaveBeenCalled();
  });

  it('CH-13821 typing @ opens the roster; the arrow keys and Enter pick, and the mention is text in the box', async () => {
    const { chat } = show();
    await userEvent.type(box(), 'Compare @jo');
    const list = picker();
    expect(optionNames(list)).toEqual(['Jonah Okafor']);
    expect(within(list).getByRole('option')).toHaveAttribute('aria-selected', 'true');
    expect(within(list).queryByRole('button')).toBeNull();
    expect(box()).toHaveAttribute('aria-activedescendant', within(list).getByRole('option').id);
    expect(box()).toHaveAttribute('aria-controls', list.id);
    await userEvent.keyboard('{Enter}');
    expect(box().value).toBe('Compare @Jonah Okafor ');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(chat.calls.send).not.toHaveBeenCalled();
    await userEvent.type(box(), 'and @');
    expect(groupNames(picker(), 'Players')).not.toContain('Jonah Okafor');
    await userEvent.keyboard('{ArrowDown}{Enter}');
    // Jonah is already mentioned, so the list starts at Eli; one arrow down is Sofia.
    expect(box().value).toBe('Compare @Jonah Okafor and @Sofia Alvarez ');
  });

  it('Escape closes the roster popover without sending, and the Ask about a player starter opens it with an @', async () => {
    const { chat } = show();
    await userEvent.click(screen.getByRole('button', { name: 'Add to your question' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Ask about a player' }));
    expect(box().value).toBe('@');
    expect(picker()).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(box().value).toBe('@');
    expect(chat.calls.send).not.toHaveBeenCalled();
  });

  it('Escape takes back the @ the Players chip put in the text, never one the coach typed', async () => {
    show();
    await userEvent.type(box(), 'Compare');
    await userEvent.click(screen.getByRole('button', { name: /Players/ }));
    expect(box().value).toBe('Compare @');
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(box().value).toBe('Compare');
    await userEvent.type(box(), ' @');
    expect(picker()).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(box().value).toBe('Compare @');
  });

  it('CH-13821 a roster with nobody says so instead of drawing an empty list', async () => {
    show(ready({ players: [] }));
    await userEvent.type(box(), '@');
    expect(screen.getByText('No active players')).toBeInTheDocument();
    // The line is a dimmed row the arrow keys pass over; the stats are still there to pick.
    expect(screen.getByRole('option', { name: 'No active players' })).toHaveAttribute('aria-disabled', 'true');
    expect(groupNames(picker(), 'Stats')[0]).toBe('Scoring average');
  });

  it('CH-13821 the picker lists the roster and the stats CoachHelm can read, and narrows both as the coach types', async () => {
    show();
    await userEvent.type(box(), '@');
    expect(groupNames(picker(), 'Players')).toEqual(['Jonah Okafor', 'Eli Brandt', 'Sofia Alvarez', 'Theo Marchetti', 'Priya Natarajan', 'Ava Lindqvist']);
    expect(groupNames(picker(), 'Stats')).toContain('Greens in regulation');
    // A fragment no player has leaves only the stats: no empty Players heading over nothing.
    await userEvent.type(box(), 'putt');
    expect(within(picker()).queryByRole('group', { name: 'Players' })).toBeNull();
    expect(groupNames(picker(), 'Stats')).toEqual(['Strokes gained putting', 'Putts per round', 'Three-putt rate', 'One-putt rate']);
    // The metric's own short name finds it too.
    await userEvent.clear(box());
    await userEvent.type(box(), '@gir');
    expect(optionNames(picker())).toEqual(['Greens in regulation']);
    // Nothing matches: one quiet line, and nothing to pick.
    await userEvent.clear(box());
    await userEvent.type(box(), '@zz');
    expect(within(picker()).getByRole('option', { name: 'No player or stat by that name' })).toHaveAttribute('aria-disabled', 'true');
    expect(box()).not.toHaveAttribute('aria-activedescendant');
  });

  it('CH-13821 a stat is picked with the keys like a player: the arrows wrap, Tab picks, and the stat is words in the box', async () => {
    const { chat } = show();
    await userEvent.type(box(), 'Who is best at @putt');
    expect(within(picker()).getByRole('option', { name: 'Strokes gained putting' })).toHaveAttribute('aria-selected', 'true');
    // Up from the first row wraps to the last.
    await userEvent.keyboard('{ArrowUp}');
    const last = within(picker()).getByRole('option', { name: 'One-putt rate' });
    expect(last).toHaveAttribute('aria-selected', 'true');
    expect(box()).toHaveAttribute('aria-activedescendant', last.id);
    await userEvent.keyboard('{ArrowDown}{ArrowDown}');
    expect(within(picker()).getByRole('option', { name: 'Putts per round' })).toHaveAttribute('aria-selected', 'true');
    hapticSpy.mockClear();
    await userEvent.keyboard('{Tab}');
    expect(box().value).toBe('Who is best at @Putts per round ');
    expect(box()).toHaveFocus();
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(hapticSpy).toHaveBeenCalledWith('select');
    expect(hapticSpy).not.toHaveBeenCalledWith('press');
    expect(chat.calls.send).not.toHaveBeenCalled();
    // A stat already in the question is not offered again.
    await userEvent.type(box(), 'and @putt');
    expect(optionNames(picker())).not.toContain('Putts per round');
  });

  it('CH-13821 a click on a row picks it without taking the focus from the box', async () => {
    show();
    await userEvent.type(box(), 'Compare @');
    await userEvent.click(within(picker()).getByRole('option', { name: 'Driving accuracy' }));
    expect(box().value).toBe('Compare @Driving accuracy ');
    expect(box()).toHaveFocus();
    expect(hapticSpy).toHaveBeenCalledWith('select');
  });

  it('CH-13821 the picker takes only its own keys: Shift+Enter is a new line, and with it closed the arrows and Enter are the box’s', async () => {
    const { chat } = show();
    await userEvent.type(box(), 'Line one @jo');
    await userEvent.keyboard('{Shift>}{Enter}{/Shift}');
    expect(box().value).toBe('Line one @jo\n');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(fireEvent.keyDown(box(), { key: 'ArrowUp' })).toBe(true);
    await userEvent.keyboard('{Enter}');
    expect(chat.calls.send).toHaveBeenCalledWith('Line one @jo');
  });

  it('the date chip starts on Any dates; a chosen range adds its sentence to what is sent, visibly, once', async () => {
    const { chat } = show();
    const chip = screen.getByRole('button', { name: /Any dates/ });
    await userEvent.click(chip);
    await userEvent.click(screen.getByRole('menuitemradio', { name: 'Last 30 days' }));
    expect(screen.getByRole('button', { name: /Last 30 days/ })).toBeInTheDocument();
    await userEvent.type(box(), 'Who is trending up?{Enter}');
    expect(chat.calls.send).toHaveBeenCalledWith('Who is trending up? Use the last 30 days.');
    expect(screen.getByRole('button', { name: /Any dates/ })).toBeInTheDocument();
    await userEvent.type(box(), 'And now?{Enter}');
    expect(chat.calls.send).toHaveBeenLastCalledWith('And now?');
  });

  it('offline, a question is held on the page, not sent and not lost; it goes when the connection is back', async () => {
    const { chat } = show();
    setOnline(false);
    await userEvent.type(box(), 'Brief me');
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(chat.calls.send).not.toHaveBeenCalled();
    // From the new chat too: the thread opens with the question in it, where the home had nowhere to show it.
    expect(document.querySelector('[data-ch-queued]')?.textContent).toBe('Brief me');
    expect(document.querySelector('.ch-aka-home')).toBeNull();
    expect(box().value).toBe('');
    setOnline(true);
    act(() => void window.dispatchEvent(new Event('online')));
    await waitFor(() => expect(chat.calls.send).toHaveBeenCalledTimes(1));
    expect(chat.calls.send).toHaveBeenCalledWith('Brief me');
  });

  it('while an action card waits the composer stays open: a new question is sent (the server sets the card aside first), and the box says so', async () => {
    const { chat } = show(ready({ thread: { id: 'c-putting', title: 'Putting inside 6 feet', messages: ASK_MSGS_ACTION } }), fakeChat());
    expect(box().placeholder).toBe('Ask, or answer the card');
    await userEvent.type(box(), 'What about Eli?{Enter}');
    expect(chat.calls.send).toHaveBeenCalledWith('What about Eli?');
    expect(code('CH-13120')).toBeNull();
  });

  it('a pill or a follow-up sent over a waiting card is sent too', async () => {
    const { chat } = show(ready({ thread: { id: 'c-putting', title: 'Putting inside 6 feet', messages: ASK_MSGS_ACTION } }), fakeChat());
    await userEvent.click(screen.getByRole('button', { name: 'stub follow-up' }));
    expect(chat.calls.send).toHaveBeenCalled();
  });

  it('CH-13421 while a reply streams Send is Stop, and Stop is silent', async () => {
    const { chat } = show(ready({ thread: { id: 'c', title: 't', messages: ASK_MSGS_ANSWER } }), fakeChat({ busy: true }));
    expect(screen.queryByRole('button', { name: 'Send' })).toBeNull();
    hapticSpy.mockClear();
    await userEvent.click(screen.getByRole('button', { name: 'Stop generating' }));
    expect(chat.calls.stop).toHaveBeenCalled();
    expect(hapticSpy).not.toHaveBeenCalled();
  });

  // A failure Try again cannot help: the daily limit. Its question would otherwise be lost.
  const refused = () => fakeChat({ error: Object.assign(new Error('refused'), { statusCode: 429, responseBody: JSON.stringify({ error: 'That is all for today.', reason: 'daily' }) }) });

  it('CH-13921 a send refused for good puts its text back once, into an empty box, and never over what was typed since', async () => {
    const chat = fakeChat();
    const view = show(ready(), chat);
    await userEvent.type(box(), 'Who should play?{Enter}');
    expect(box().value).toBe('');
    view.rerenderWith(ready(), refused());
    await waitFor(() => expect(box().value).toBe('Who should play?'));
    await userEvent.type(box(), ' Today.');
    view.rerenderWith(ready(), refused());
    expect(box().value).toBe('Who should play? Today.');
    // Once it has come back, a box the coach emptied stays empty while the same failure is still showing.
    await userEvent.clear(box());
    view.rerenderWith(ready(), refused());
    expect(box().value).toBe('');
  });

  it('CH-13921 a failure with something already typed leaves the new text alone', async () => {
    const view = show(ready(), fakeChat());
    await userEvent.type(box(), 'First{Enter}');
    await userEvent.type(box(), 'Second');
    view.rerenderWith(ready(), refused());
    expect(box().value).toBe('Second');
  });

  it('CH-13921 a failure that offers Try again leaves the box empty: the question is asked again from one place (SPEC ST-3.failed-send)', async () => {
    const view = show(ready(), fakeChat());
    await userEvent.type(box(), 'Who should play?{Enter}');
    view.rerenderWith(ready(), fakeChat({ error: new Error('Something went wrong') }));
    await act(async () => {});
    expect(box().value).toBe('');
  });
});

describe('a stream that ends with no answer', () => {
  const asked: UIMessage[] = [{ id: 'u1', role: 'user', parts: [{ type: 'text', text: 'Who should play Saturday?' }] } as UIMessage];
  const noticeOf = () => JSON.parse(screen.getByTestId('thread-props').textContent ?? '{}').error as { message: string; recovery: string } | null;

  it('says the answer did not finish and offers Retry, instead of showing the question alone', () => {
    show(ready({ thread: { id: 'c', title: 't', messages: asked } }), fakeChat());
    expect(noticeOf()).toEqual({ message: "This answer didn't finish coming through.", recovery: 'retry' });
  });

  it('Retry asks the same question again through the hook, once', async () => {
    const { chat } = show(ready({ thread: { id: 'c', title: 't', messages: asked } }), fakeChat());
    await userEvent.click(screen.getByRole('button', { name: 'stub retry' }));
    expect(chat.calls.retry).toHaveBeenCalledTimes(1);
    expect(chat.calls.send).not.toHaveBeenCalled();
  });

  it('is also said when the answer holds only progress steps', () => {
    const steps: UIMessage[] = [...asked, { id: 'a1', role: 'assistant', parts: [{ type: 'data-progress', id: 's1', data: { label: 'Reading the team', state: 'active' } }] } as unknown as UIMessage];
    show(ready({ thread: { id: 'c', title: 't', messages: steps } }), fakeChat());
    expect(noticeOf()?.message).toBe("This answer didn't finish coming through.");
  });

  it('is not said while the reply is still streaming, after an answer, or when a real error is showing', () => {
    show(ready({ thread: { id: 'c', title: 't', messages: asked } }), fakeChat({ busy: true }));
    expect(noticeOf()).toBeNull();
    cleanup();
    show(ready({ thread: { id: 'c', title: 't', messages: ASK_MSGS_ANSWER } }), fakeChat());
    expect(noticeOf()).toBeNull();
    cleanup();
    show(ready({ thread: { id: 'c', title: 't', messages: asked } }), fakeChat({ error: new Error('Something went wrong') }));
    expect(noticeOf()?.message).toBe('Something went wrong');
  });
});

describe('the composer on the phone', () => {
  beforeEach(() => {
    phoneState.on = true;
  });

  it('is one row (plus, text, mention, Send) docked at the foot, with no chips', () => {
    show();
    expect(screen.getByRole('button', { name: 'Add to your question' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mention a player or stat' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Players/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Any dates/ })).toBeNull();
    expect(document.querySelector('.ch-ask-dock .ch-ask-foot')).toBeNull();
    expect(document.querySelector('.ch-ask-dock')).not.toBeNull();
  });

  it('CH-C6 says CoachHelm is AI and can be wrong at the end of the page, on a new chat and in a thread, clear of the message bar', () => {
    const line = 'CoachHelm is AI and can be wrong. Check the numbers behind an answer.';
    show();
    expect(document.querySelector('.ch-ask-scroll')?.lastElementChild?.textContent).toBe(line);
    cleanup();
    show(ready({ thread: { id: 'c', title: 't', messages: ASK_MSGS_ANSWER } }), fakeChat());
    expect(document.querySelector('.ch-ask-scroll')?.lastElementChild?.textContent).toBe(line);
  });

  it('CH-13821 the @ key opens a sheet of the whole roster and the stats, and a tap puts @Name in the text (RD-010)', async () => {
    show();
    await userEvent.click(screen.getByRole('button', { name: 'Mention a player or stat' }));
    const sheet = within(screen.getByRole('dialog', { name: 'Mention a player or stat' }));
    // Nothing to type into: the roster is listed whole.
    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(sheet.getByRole('list', { name: 'Stats' })).toBeInTheDocument();
    await userEvent.click(sheet.getByRole('button', { name: 'Eli Brandt' }));
    expect(box().value).toBe('@Eli Brandt ');
    expect(hapticSpy).toHaveBeenCalledWith('select');
  });

  it('CH-13821 typing @ on the phone opens the same list; the return key picks the first row', async () => {
    show();
    await userEvent.type(box(), 'How is @so');
    expect(optionNames(picker())).toEqual(['Sofia Alvarez']);
    await userEvent.keyboard('{Enter}');
    expect(box().value).toBe('How is @Sofia Alvarez ');
  });
});

describe('the new chat page (phone)', () => {
  beforeEach(() => {
    phoneState.on = true;
  });

  it('with no recorded round the line says what is left and opens the steps, and nothing claims what stands out', async () => {
    show(ready(PREVIEW_ASK_NOROUNDS));
    await userEvent.click(screen.getByRole('button', { name: /steps? and I can start/ }));
    expect(screen.getByRole('progressbar', { name: 'Setup' })).toBeInTheDocument();
    expect(document.querySelector('.ch-aka-cards')).toBeNull();
    expect(document.querySelector('.ch-aka-home')!.textContent).not.toContain('Nothing stands out');
  });

  it('puts History, the title and New chat in the phone top bar, and hides the tab bar while a thread is open', async () => {
    const { chat } = show(ready({ thread: { id: 'c-putting', title: 'Putting inside 6 feet', messages: ASK_MSGS_ANSWER } }), fakeChat());
    const top = within(screen.getByTestId('phone-top'));
    expect(top.getByRole('button', { name: 'Chats' })).toBeInTheDocument();
    expect(top.getByText('Putting inside 6 feet')).toBeInTheDocument();
    expect(screen.getByTestId('probe')).toHaveAttribute('data-notabs', 'true');
    await userEvent.click(top.getByRole('button', { name: 'New chat' }));
    expect(chat.calls.newConversation).toHaveBeenCalled();
  });
});

describe('History: the standing panel (desktop)', () => {
  it('groups the chats as Today, This week and Earlier in the team zone, each a link, and marks the open one', () => {
    show(ready({ thread: { id: 'c-putting', title: 'Putting inside 6 feet', messages: ASK_MSGS_ANSWER } }), fakeChat());
    const panel = within(screen.getByRole('complementary', { name: 'Chats' }));
    expect(panel.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['Today', 'This week', 'Earlier']);
    const open = panel.getByRole('link', { name: chatNamed('Putting inside 6 feet') });
    expect(open).toHaveAttribute('href', '/golf/dashboard/coachhelm?view=ask&c=c-putting');
    expect(open).toHaveAttribute('aria-current', 'page');
    expect(code('CH-13823')).toBe(open);
    expect(panel.getByRole('link', { name: chatNamed('Weekly brief, Sept 29') })).not.toHaveAttribute('aria-current');
  });

  it('choosing a chat takes the selected look on the tap and dims the conversation until it lands; a click for a new tab is still just the link', async () => {
    router.push.mockImplementationOnce(() => new Promise(() => {}));
    try {
      show(ready({ thread: { id: 'c-putting', title: 'Putting inside 6 feet', messages: ASK_MSGS_ANSWER } }), fakeChat());
      const panel = within(screen.getByRole('complementary', { name: 'Chats' }));
      const main = document.querySelector('main.ch-ask')!;
      const other = panel.getByRole('link', { name: chatNamed('Weekly brief, Sept 29') });
      // A modified click is the browser's (a new tab): nothing is switched.
      other.addEventListener('click', (e) => e.preventDefault(), { once: true });
      fireEvent.click(other, { ctrlKey: true });
      expect(router.push).not.toHaveBeenCalled();
      expect(main.hasAttribute('aria-busy')).toBe(false);

      await userEvent.click(other);
      expect(router.push).toHaveBeenCalledWith(other.getAttribute('href'));
      await waitFor(() => expect(main.getAttribute('aria-busy')).toBe('true'));
      expect(main.getAttribute('data-switch')).toBe('chat');
      expect(other).toHaveAttribute('aria-current', 'page');
      expect(panel.getByRole('link', { name: chatNamed('Putting inside 6 feet') })).not.toHaveAttribute('aria-current');
    } finally {
      router.push.mockReset();
    }
  });

  it('CH-13324 Search chats filters by title, and a search with no match says so', async () => {
    show();
    const panel = within(screen.getByRole('complementary', { name: 'Chats' }));
    await userEvent.type(panel.getByRole('searchbox', { name: 'Search chats' }), 'QUAL');
    expect(panel.getAllByRole('link').map((l) => l.querySelector('.ch-aka-hist__t')!.textContent)).toEqual(['Qualifier lineup for Oct 6']);
    await userEvent.clear(panel.getByRole('searchbox', { name: 'Search chats' }));
    await userEvent.type(panel.getByRole('searchbox', { name: 'Search chats' }), 'zzz');
    expect(code('CH-13324')?.textContent).toBe('No chats match “zzz”.');
    expect(panel.queryAllByRole('link')).toHaveLength(0);
  });

  it('CH-13620 Hide chats folds the panel away (inert) and moves Show chats and New chat into the header; Show chats brings it back', async () => {
    show();
    const aside = () => document.querySelector('aside.ch-ask-hist') as HTMLElement;
    expect(aside().classList.contains('is-closed')).toBe(false);
    await userEvent.click(screen.getByRole('button', { name: 'Hide chats' }));
    expect(aside().classList.contains('is-closed')).toBe(true);
    expect(aside().hasAttribute('inert')).toBe(true);
    expect(document.querySelector('.ch-ask-body')!.classList.contains('has-panel')).toBe(false);
    const head = within(document.querySelector('.ch-ask-head') as HTMLElement);
    expect(head.getByRole('button', { name: 'New chat' })).toBeInTheDocument();
    await userEvent.click(head.getByRole('button', { name: 'Show chats' }));
    expect(aside().classList.contains('is-closed')).toBe(false);
    expect(document.querySelector('.ch-ask-head')!.querySelector('button')).toBeNull();
  });

  it("a player's Ask on a desk has no chats column, so the conversation is the body's first track, and New chat is in the header", () => {
    // Owner's preview, 11 Nov 2026: the coach's empty chats column held a player's whole Ask in 280px.
    show(ready({ role: 'player' }));
    const body = document.querySelector('.ch-ask-body')!;
    expect(body.classList.contains('is-solo')).toBe(true);
    expect(body.classList.contains('has-panel')).toBe(false);
    expect(body.firstElementChild?.classList.contains('ch-ask-main')).toBe(true);
    const head = within(document.querySelector('.ch-ask-head') as HTMLElement);
    expect(head.queryByRole('button', { name: 'Show chats' })).toBeNull();
    expect(head.getByRole('button', { name: 'New chat' })).toBeInTheDocument();
  });

  // Finding 8 (audit 2026-12-02): a player's Ask has no roster to mention.
  it("a player's new chat has no Players chip; the coach's has", () => {
    show(ready({ role: 'player' }));
    expect(screen.queryByRole('button', { name: /^Players$/ })).toBeNull();
    cleanup();
    show();
    expect(screen.getByRole('button', { name: /Players/ })).toBeInTheDocument();
  });

  it('New chat starts a fresh thread at once (no server trip), clears the address and closes the evidence', async () => {
    const { chat } = show(ready({ thread: { id: 'c-putting', title: 'Putting inside 6 feet', messages: ASK_MSGS_ANSWER } }), fakeChat(), undefined);
    await userEvent.click(within(screen.getByRole('complementary', { name: 'Chats' })).getByRole('button', { name: 'New chat' }));
    expect(chat.calls.newConversation).toHaveBeenCalled();
    expect(replaceState).toHaveBeenCalledWith(window.history.state, '', '/golf/dashboard/coachhelm?view=ask');
    expect(router.push).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('New chat');
  });

  // 21 Dec 2026: the empty state had a New chat of its own right under the rail's, so an empty list offered it twice. The rail's is the one.
  it('CH-13323 no chats yet is its own state, not a search box over nothing, and New chat is offered once', async () => {
    const { chat } = show(ready({ conversations: { list: [], error: false } }));
    expect(code('CH-13323')?.textContent).toBe('No chats yetAsk your first question and it will be kept here.');
    expect(screen.queryByRole('searchbox', { name: 'Search chats' })).toBeNull();
    const keys = within(screen.getByRole('complementary', { name: 'Chats' })).getAllByRole('button', { name: 'New chat' });
    expect(keys).toHaveLength(1);
    await userEvent.click(keys[0]!);
    expect(chat.calls.newConversation).toHaveBeenCalled();
  });

  it('CH-13222 a chat list that did not load is a notice with Try again, never "No chats yet"', async () => {
    show(ready({ conversations: { list: [], error: true } }));
    expect(code('CH-13222')?.textContent).toMatch(/Your chats didn’t load/);
    expect(code('CH-13323')).toBeNull();
    await userEvent.click(within(code('CH-13222') as HTMLElement).getByRole('button', { name: 'Try again' }));
    expect(router.refresh).toHaveBeenCalled();
  });
});

describe('History: the phone sheet', () => {
  beforeEach(() => {
    phoneState.on = true;
  });
  const drawer = () => document.querySelector('dialog.ch-ask-drawer') as HTMLDialogElement;

  it('CH-13822 the Chats button opens the drawer; Esc, the scrim and choosing a chat close it', async () => {
    show();
    expect(drawer().open).toBe(false);
    await userEvent.click(screen.getByRole('button', { name: 'Chats' }));
    expect(drawer().open).toBe(true);
    // Its title takes focus as it opens, not New chat: a tap-opened drawer shows no ring and no tooltip on a key.
    const title = within(drawer()).getByRole('heading', { name: 'Chats' });
    await waitFor(() => expect(title).toHaveFocus());
    expect(within(drawer()).getByRole('button', { name: 'New chat' })).not.toHaveFocus();
    fireEvent(drawer(), new Event('cancel', { cancelable: true }));
    await waitFor(() => expect(drawer().open).toBe(false));

    await userEvent.click(screen.getByRole('button', { name: 'Chats' }));
    fireEvent.click(drawer());
    await waitFor(() => expect(drawer().open).toBe(false));

    await userEvent.click(screen.getByRole('button', { name: 'Chats' }));
    await userEvent.click(within(drawer()).getByRole('link', { name: chatNamed('Weekly brief, Sept 29') }));
    await waitFor(() => expect(drawer().open).toBe(false));
  });

  it('a row centres a one-line title in its 44 (11 + 22 + 11), and a long title takes a second line rather than a cut (C2)', () => {
    const css = readFileSync(join(__dirname, '../styles/coachhelm-ask.css'), 'utf8');
    const rule = css.slice(css.indexOf('.ch-ask-drawer .ch-ask-hist__row {'), css.indexOf('}', css.indexOf('.ch-ask-drawer .ch-ask-hist__row {')));
    expect(rule).toMatch(/line-height: 22px;/);
    expect(rule).toMatch(/padding-block: var\(--ch-space-3\);/); // 12px, from the space scale
    const row = css.slice(css.indexOf('.ch-ask-hist__row {'), css.indexOf('}', css.indexOf('.ch-ask-hist__row {')));
    expect(row).toMatch(/-webkit-line-clamp: 2;/);
    expect(row).not.toMatch(/white-space: nowrap/);
  });

  it('CH-13621 a drag down on its head past 80px closes it (RD-010); a nudge of a few pixels leaves it open', async () => {
    show();
    await userEvent.click(screen.getByRole('button', { name: 'Chats' }));
    const head = drawer().querySelector('.ch-ask-hist__drag') as HTMLElement;
    const drag = (dy: number) => {
      fireEvent.pointerDown(head, { button: 0, clientY: 300, pointerId: 1, isPrimary: true });
      fireEvent.pointerMove(window, { clientY: 300 + dy, pointerId: 1, isPrimary: true });
      fireEvent.pointerUp(window, { clientY: 300 + dy, pointerId: 1, isPrimary: true });
    };
    drag(5);
    expect(drawer().open).toBe(true);
    drag(120);
    await waitFor(() => expect(drawer().open).toBe(false));
  });

  it('New chat in the drawer starts a fresh thread and closes it', async () => {
    const { chat } = show();
    await userEvent.click(screen.getByRole('button', { name: 'Chats' }));
    await userEvent.click(within(drawer()).getByRole('button', { name: 'New chat' }));
    expect(chat.calls.newConversation).toHaveBeenCalled();
    await waitFor(() => expect(drawer().open).toBe(false));
  });

  it('CH-13323 the drawer with no chats says No chats yet, with New chat', async () => {
    show(ready({ conversations: { list: [], error: false } }));
    await userEvent.click(screen.getByRole('button', { name: 'Chats' }));
    expect(within(drawer()).getAllByRole('button', { name: 'New chat' })).toHaveLength(1);
    expect(within(drawer()).getByText('No chats yet')).toBeInTheDocument();
    expect(within(drawer()).getByText('Ask your first question and it will be kept here.')).toBeInTheDocument();
  });
});

describe('the container', () => {
  it('CH-13922 a new thread lands in History at once, titled by the first question, and the address names it', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(ASK_NOW));
    const { chat } = show();
    await userEvent.type(box(), 'Why are we missing so many short putts lately?{Enter}', { advanceTimers: () => {} });
    await act(async () => {
      chat.seen.options!.onConversationId?.('c-new');
      await Promise.resolve();
    });
    const link = within(screen.getByRole('complementary', { name: 'Chats' })).getByRole('link', { name: chatNamed('Why are we missing so many short putts lately?') });
    expect(link).toHaveAttribute('href', '/golf/dashboard/coachhelm?view=ask&c=c-new');
    expect(link).toHaveAttribute('aria-current', 'page');
    expect(replaceState).toHaveBeenCalledWith(window.history.state, '', '/golf/dashboard/coachhelm?view=ask&c=c-new');
  });

  it('opens a saved thread on its messages, with the conversation id the hook continues', () => {
    const { chat } = show(ready({ thread: { id: 'c-putting', title: 'Putting inside 6 feet', messages: ASK_MSGS_ANSWER } }), fakeChat());
    expect(chat.seen.options).toMatchObject({ conversationId: 'c-putting', initialMessages: ASK_MSGS_ANSWER });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Putting inside 6 feet');
    expect(screen.getByTestId('thread')).toBeInTheDocument();
    expect(document.querySelector('.ch-ask-dock')).not.toBeNull();
    expect(screen.getByText('CoachHelm is AI and can be wrong. Check the numbers behind an answer.')).toBeInTheDocument();
  });

  it('G7 on a desk’s new chat the line follows the question box inside the page, not pinned under the scroller, where the box ran beneath it', () => {
    show();
    const foot = screen.getByText('CoachHelm is AI and can be wrong. Check the numbers behind an answer.');
    const page = document.querySelector('.ch-ask-scroll.is-home') as HTMLElement;
    expect(page.contains(foot)).toBe(true);
    expect(page.lastElementChild).toBe(foot);
    const question = document.querySelector('.ch-ask-cmp.is-hero') as HTMLElement;
    expect(page.contains(question)).toBe(true);
    expect(question.compareDocumentPosition(foot) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(document.querySelectorAll('.ch-ask-foot')).toHaveLength(1);
  });

  it('hands the thread the failed answer as a sentence with what to offer, by the rule of the stream route', () => {
    const cases: Array<[unknown, { message: string; recovery: string }]> = [
      [{ statusCode: 429, responseBody: JSON.stringify({ error: 'Too many requests. Please slow down.' }) }, { message: "You're asking quickly. Wait a moment, then try again.", recovery: 'retry' }],
      [{ statusCode: 429, responseBody: JSON.stringify({ error: 'You have reached today’s analysis limit for your program. It resets tomorrow.', reason: 'gated' }) }, { message: 'You have reached today’s analysis limit for your program. It resets tomorrow.', recovery: 'none' }],
      [{ statusCode: 404, responseBody: JSON.stringify({ error: 'Conversation not found' }) }, { message: "That conversation isn't available. Start a new chat.", recovery: 'new-chat' }],
      [new TypeError('Failed to fetch'), { message: 'Something went wrong while answering. Try again.', recovery: 'retry' }],
    ];
    for (const [error, want] of cases) {
      const { unmount } = show(ready({ thread: { id: 'c', title: 't', messages: ASK_MSGS_ANSWER } }), fakeChat({ error }));
      const props = JSON.parse(screen.getByTestId('thread-props').textContent!) as { error: unknown };
      expect(props.error).toEqual(want);
      unmount();
    }
    show(ready({ thread: { id: 'c', title: 't', messages: ASK_MSGS_ANSWER } }), fakeChat());
    expect(JSON.parse(screen.getByTestId('thread-props').textContent!)).toMatchObject({ error: null });
  });

  it('wires the thread\'s Try again to the hook\'s retry, New chat to a fresh thread, Confirm to approve, and a follow-up to send; offline and phone go through', async () => {
    setOnline(false);
    const { chat } = show(ready({ thread: { id: 'c', title: 't', messages: ASK_MSGS_ANSWER } }), fakeChat());
    expect(JSON.parse(screen.getByTestId('thread-props').textContent!)).toMatchObject({ offline: true, phone: false });
    setOnline(true);
    await userEvent.click(screen.getByRole('button', { name: 'stub retry' }));
    expect(chat.calls.retry).toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'stub approve' }));
    expect(chat.calls.approve).toHaveBeenCalledWith('approval-1');
    await userEvent.click(screen.getByRole('button', { name: 'stub follow-up' }));
    expect(chat.calls.send).toHaveBeenCalledWith('A follow-up');
    await userEvent.click(screen.getByRole('button', { name: 'stub new chat' }));
    expect(chat.calls.newConversation).toHaveBeenCalled();
  });

  it('a written draft opens beside the thread on desktop, where the evidence does, and the two never stand together', async () => {
    show(ready({ thread: { id: 'c', title: 't', messages: ASK_MSGS_ANSWER } }), fakeChat());
    await userEvent.click(screen.getByRole('button', { name: 'stub draft' }));
    const body = document.querySelector('.ch-ask-body')!;
    expect(body.querySelector(':scope > .ch-ask-ev.is-draft')).toHaveTextContent('Eli, October');
    expect(body).toHaveClass('has-evidence', 'has-draft');
    await userEvent.click(screen.getByRole('button', { name: 'stub evidence' }));
    expect(body.querySelector('.ch-ask-ev.is-draft')).toBeNull();
    expect(body.querySelector(':scope > .ch-ask-ev')).toContainElement(screen.getByTestId('evidence'));
    expect(body).not.toHaveClass('has-draft');
  });

  it('the evidence opens beside the thread on desktop, and in a sheet on the phone; either closes', async () => {
    show(ready({ thread: { id: 'c', title: 't', messages: ASK_MSGS_ANSWER } }), fakeChat());
    expect(screen.queryByTestId('evidence')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'stub evidence' }));
    // 21 Dec 2026: the column is a plain box. The panel inside it (stubbed here) is the landmark and names itself; Ask wrapped it in a
    // second one of the same name, so a screen reader met two "Evidence" regions, one inside the other.
    expect(document.querySelector('.ch-ask-body > .ch-ask-ev')).toContainElement(screen.getByTestId('evidence'));
    expect(screen.queryByRole('complementary', { name: 'Evidence' })).toBeNull();
    expect(screen.getByTestId('evidence')).toHaveAttribute('data-phone', 'false');
    expect(document.querySelector('.ch-ask-body')!.classList.contains('has-evidence')).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: 'stub close evidence' }));
    expect(screen.queryByTestId('evidence')).toBeNull();
    // CH-C14: where the browser can animate, it stays until it has slid out: closed, out of reach, the room already given back.
    const exits: { el: Element; onfinish: (() => void) | null; cancel: () => void }[] = [];
    Element.prototype.animate = function (this: Element) {
      const a = { el: this, onfinish: null, cancel: vi.fn() };
      if (this.classList.contains('ch-ask-ev')) exits.push(a);
      return a as unknown as Animation;
    } as typeof Element.prototype.animate;
    try {
      await userEvent.click(screen.getByRole('button', { name: 'stub evidence' }));
      await userEvent.click(screen.getByRole('button', { name: 'stub close evidence' }));
      const body = document.querySelector('.ch-ask-body')!;
      expect(screen.getByTestId('evidence')).toHaveAttribute('data-open', 'false');
      expect(screen.getByTestId('evidence')).toHaveTextContent('Jonah Okafor');
      expect(body.querySelector('.ch-ask-ev')).toHaveAttribute('inert');
      expect(body.classList.contains('has-evidence')).toBe(false);
      expect(body.classList.contains('is-ev-leaving')).toBe(true);
      expect(exits).toHaveLength(1);
      act(() => exits[0]!.onfinish?.());
      expect(screen.queryByTestId('evidence')).toBeNull();
      expect(body.classList.contains('is-ev-leaving')).toBe(false);
    } finally {
      delete (Element.prototype as { animate?: unknown }).animate;
    }
    cleanup();
    phoneState.on = true;
    show(ready({ thread: { id: 'c', title: 't', messages: ASK_MSGS_ANSWER } }), fakeChat());
    await userEvent.click(screen.getByRole('button', { name: 'stub evidence' }));
    // The panel owns its sheet on the phone (its dialog is tested in coachhelm-thread-ui › the evidence panel); Ask
    // renders it once, with no Modal of its own around it, so only one Evidence sheet ever opens.
    expect(screen.getAllByTestId('evidence')).toHaveLength(1);
    expect(screen.getByTestId('evidence')).toHaveAttribute('data-phone', 'true');
    expect(document.querySelector('dialog[open]')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'stub close evidence' }));
    // Closed, the sheet stays mounted with open={false} so it slides out (audit A-18), still showing what it showed.
    expect(screen.getByTestId('evidence')).toHaveAttribute('data-open', 'false');
    expect(screen.getByTestId('evidence')).toHaveTextContent('Jonah Okafor');
  });
});

describe('CH-13225 a section that crashes leaves the rest of the page usable', () => {
  it('a crash in the thread is a notice with Try again, and History and the message box still work', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    crash.on = true;
    show(ready({ thread: { id: 'c-putting', title: 'Putting inside 6 feet', messages: ASK_MSGS_ANSWER } }), fakeChat());
    const notice = code('CH-13225') as HTMLElement;
    expect(notice.textContent).toMatch(/The conversation couldn’t be shown.*The rest of the page is fine\. Try again\./);
    expect(within(screen.getByRole('complementary', { name: 'Chats' })).getAllByRole('link').length).toBeGreaterThan(0);
    expect(screen.getByRole('textbox', { name: 'Reply to CoachHelm' })).toBeInTheDocument();
    crash.on = false;
    await userEvent.click(within(notice).getByRole('button', { name: 'Try again' }));
    expect(screen.getByTestId('thread')).toBeInTheDocument();
    spy.mockRestore();
  });
});

describe('the states that stand in for the thread', () => {
  it('CH-13321 an empty roster is the first-run page with Invite players, the sub-tab strip, and no composer', () => {
    // The strip is the route's, above the view (N13C-67).
    showUnderSwitch({ status: 'noRoster', teamName: 'Finley University' });
    expect(code('CH-13321')?.textContent).toMatch(/Add players to ask CoachHelm.*CoachHelm answers from your players’ rounds, stats and schedule\. Once your roster is in, ask about anyone on it\./);
    expect(screen.getByRole('link', { name: 'Invite players' })).toHaveAttribute('href', '/golf/dashboard/roster?invite=1');
    expect(screen.getByRole('radiogroup', { name: 'CoachHelm view' })).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('CH-13221 CH-1211 a program that did not load is the page failure (an alert in the danger tone) with Try again and no composer, and Try again refreshes the page', async () => {
    show({ status: 'failed' });
    expect(code('CH-13221')?.textContent).toMatch(/Ask CoachHelm couldn’t load your program/);
    expect(code('CH-13221')).toHaveAttribute('role', 'alert');
    expect(code('CH-13221')).toHaveClass('ch-empty-page--danger');
    expect(screen.queryByRole('textbox')).toBeNull();
    await userEvent.click(within(code('CH-13221') as HTMLElement).getByRole('button', { name: 'Try again' }));
    expect(router.refresh).toHaveBeenCalled();
  });

  it('CH-13221 a player’s says it is their golf that did not load, never a program', () => {
    show({ status: 'failed', player: true });
    expect(code('CH-13221')?.textContent).toMatch(/couldn’t load your golf.*Your rounds and stats are safe/);
    expect(code('CH-13221')?.textContent).not.toMatch(/program/);
  });

  it('CH-13320 a conversation that will not open is an alert with Start a new chat, and the composer still works', async () => {
    const { chat } = show(ready({ notFound: true }));
    const alert = code('CH-13320') as HTMLElement;
    expect(alert).toHaveAttribute('role', 'alert');
    expect(alert.textContent).toMatch(/That conversation isn’t availableIt may have been deleted, or it belongs to another coach\. Your other chats are on the left\.Start a new chat/);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Chat not found');
    expect(chat.seen.options).toMatchObject({ conversationId: null });
    expect(screen.getByRole('textbox', { name: 'Reply to CoachHelm' })).toBeInTheDocument();
    await userEvent.click(within(alert).getByRole('button', { name: 'Start a new chat' }));
    expect(chat.calls.newConversation).toHaveBeenCalled();
    expect(code('CH-13320')).toBeNull();
  });

  it('CH-13320 on the phone the alert points at Chats instead of "on the left"', () => {
    phoneState.on = true;
    show(ready({ notFound: true }));
    expect(code('CH-13320')!.textContent).toMatch(/Your other chats are under Chats, at the top\./);
  });

  it('CH-13224 a conversation whose messages did not read is a notice with Try again, and no composer to write into it', async () => {
    show(ready({ threadFailed: true }));
    expect(code('CH-13224')?.textContent).toMatch(/That conversation didn’t load/);
    expect(screen.queryByRole('textbox')).toBeNull();
    await userEvent.click(within(code('CH-13224') as HTMLElement).getByRole('button', { name: 'Try again' }));
    expect(router.refresh).toHaveBeenCalled();
  });

  it.each([[false], [true]])('CH-13224 "Start a new chat" leaves the failed page for an empty chat (phone: %s)', async (phone) => {
    phoneState.on = phone;
    show(ready({ threadFailed: true }));
    await userEvent.click(within(code('CH-13224') as HTMLElement).getByRole('button', { name: 'Start a new chat' }));
    expect(code('CH-13224')).toBeNull();
    expect(screen.getByRole('textbox', { name: /ask/i })).toBeInTheDocument();
  });

  it('CH-13420 the skeleton is aria-busy and draws the sub-tab strip, the chats and the greeting in place, with no script', () => {
    render(<AskSkeleton />);
    const sk = code('CH-13420') as HTMLElement;
    expect(sk).toHaveAttribute('aria-busy', 'true');
    expect(sk).toHaveAttribute('aria-label', 'Loading Ask CoachHelm');
    expect(sk.querySelectorAll('.ch-skel').length).toBeGreaterThan(8);
  });

  it('CH-13820 the page is one landmark labelled Ask CoachHelm, with the chats as a complementary region', () => {
    show();
    expect(screen.getByRole('main', { name: 'Ask CoachHelm' })).toBeInTheDocument();
    expect(screen.getByRole('complementary', { name: 'Chats' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Conversation' })).toBeInTheDocument();
  });
});

// Audit 2026-12-02 finding 2, decision C2: a chat can be renamed in place and deleted behind an Undo; its whole name shows.
describe('C2 renaming and deleting a chat', () => {
  const calls: Array<{ url: string; method: string; body: unknown }> = [];
  let answer: (method: string) => { status: number; body: unknown } = () => ({ status: 200, body: { conversation: { title: 'x' } } });
  beforeEach(() => {
    calls.length = 0;
    answer = () => ({ status: 200, body: { conversation: { title: 'x' } } });
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const method = init?.method ?? 'GET';
      calls.push({ url: String(input), method, body: init?.body ? JSON.parse(String(init.body)) : null });
      const a = answer(method);
      return new Response(JSON.stringify(a.body), { status: a.status, headers: { 'content-type': 'application/json' } });
    });
  });
  afterEach(() => vi.mocked(globalThis.fetch).mockRestore());
  const panel = () => within(screen.getByRole('complementary', { name: 'Chats' }));

  it('Delete takes the chat off the list at once, then offers Undo, which brings it back and restores it on the server', async () => {
    show();
    await userEvent.click(panel().getByRole('button', { name: 'Options for Weekly brief, Sept 29' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Delete' }));
    expect(panel().queryByRole('link', { name: chatNamed('Weekly brief, Sept 29') })).toBeNull();
    await waitFor(() => expect(code('CH-13928')).not.toBeNull());
    expect(calls[0]).toMatchObject({ url: '/api/coachhelm/v3/chat/conversations/c-brief', method: 'DELETE' });
    await userEvent.click(within(code('CH-13928') as HTMLElement).getByRole('button', { name: 'Undo' }));
    expect(panel().getByRole('link', { name: chatNamed('Weekly brief, Sept 29') })).toBeTruthy();
    await waitFor(() => expect(calls[1]).toMatchObject({ method: 'PATCH', body: { archived: false } }));
  });

  it('a delete the server refuses puts the chat back and says so', async () => {
    answer = () => ({ status: 500, body: { error: 'Internal error' } });
    show();
    await userEvent.click(panel().getByRole('button', { name: 'Options for Weekly brief, Sept 29' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Delete' }));
    await waitFor(() => expect(code('CH-13927')).not.toBeNull());
    expect(panel().getByRole('link', { name: chatNamed('Weekly brief, Sept 29') })).toBeTruthy();
  });

  it('Rename turns the row into its name; Enter saves the new one, Esc keeps the old', async () => {
    show();
    await userEvent.click(panel().getByRole('button', { name: 'Options for Weekly brief, Sept 29' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Rename' }));
    const field = panel().getByRole('textbox', { name: 'Chat name' });
    await userEvent.clear(field);
    await userEvent.type(field, 'Cole, lag putting{Enter}');
    expect(panel().getByRole('link', { name: chatNamed('Cole, lag putting') })).toBeTruthy();
    await waitFor(() => expect(calls[0]).toMatchObject({ url: '/api/coachhelm/v3/chat/conversations/c-brief', method: 'PATCH', body: { title: 'Cole, lag putting' } }));

    await userEvent.click(panel().getByRole('button', { name: 'Options for Cole, lag putting' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Rename' }));
    await userEvent.type(panel().getByRole('textbox', { name: 'Chat name' }), 'something else{Escape}');
    expect(panel().getByRole('link', { name: chatNamed('Cole, lag putting') })).toBeTruthy();
    expect(calls).toHaveLength(1);
  });

  // Review of #2723, item 2: focus is never dropped on the page after either action.
  it('after Rename, focus is back on that row’s Options', async () => {
    show();
    await userEvent.click(panel().getByRole('button', { name: 'Options for Weekly brief, Sept 29' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Rename' }));
    const field = panel().getByRole('textbox', { name: 'Chat name' });
    await userEvent.clear(field);
    await userEvent.type(field, 'Cole, lag putting{Enter}');
    expect(panel().getByRole('button', { name: 'Options for Cole, lag putting' })).toHaveFocus();
  });

  it('after Delete, focus moves to the next chat in the list', async () => {
    show();
    const rows = () => panel().getAllByRole('link').filter((a) => a.classList.contains('ch-ask-hist__row'));
    const names = rows().map((a) => a.querySelector('.ch-aka-hist__t')!.textContent);
    const at = names.indexOf('Weekly brief, Sept 29');
    const next = names[at + 1] ?? names[at - 1];
    await userEvent.click(panel().getByRole('button', { name: 'Options for Weekly brief, Sept 29' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Delete' }));
    expect(panel().getByRole('link', { name: chatNamed(next!) })).toHaveFocus();
  });

  // Review of #2723, item 3: the chat that is answering cannot be deleted mid-reply, and its Delete says why instead of doing nothing.
  it('the chat that is answering has its Delete dimmed, with the reason', async () => {
    show(ready({ thread: { id: 'c-brief', title: 'Weekly brief, Sept 29', messages: ASK_MSGS_ANSWER } }), fakeChat({ busy: true }));
    await userEvent.click(panel().getByRole('button', { name: 'Options for Weekly brief, Sept 29' }));
    const del = screen.getByRole('menuitem', { name: /Delete/ });
    expect(del).toBeDisabled();
    expect(del).toHaveTextContent('Stop the answer first.');
    expect(calls).toHaveLength(0);
  });
});

// Audit 2026-12-02 finding 4: a chat reopened on a turn cut off before it finished offers Try again, which asks the question again.
describe('finding 4 a reopened cut-off turn', () => {
  const cut = [
    { id: 'u-cut', role: 'user', parts: [{ type: 'text', text: 'How is Cole putting?' }] },
    { id: 'a-cut', role: 'assistant', parts: [{ type: 'data-turn-incomplete', id: 'turn-verdict', data: { note: 'Stopped before it finished.' } }] },
  ] as unknown as UIMessage[];

  it('is not also said to have failed, and Try again on it (the thread draws it from the turn itself) asks the hook to retry', async () => {
    const chat = fakeChat();
    show(ready({ thread: { id: 'c-cut', title: 'Cole putting', messages: cut } }), chat);
    expect(JSON.parse(screen.getByTestId('thread-props').textContent!)).toMatchObject({ error: null });
    await userEvent.click(screen.getByRole('button', { name: 'stub retry' }));
    // The hook's retry finds the stored question after a remount (useCoachHelmChat test) and replaces the cut-off answer.
    expect(chat.calls.retry).toHaveBeenCalledTimes(1);
    expect(chat.calls.send).not.toHaveBeenCalled();
  });
});

describe('CoachHelm Ask option A, step 1: the look reaches the page (docs/clubhouse/coachhelm-ask)', () => {
  const lookTree = (load: ChAskLoad) => (
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <PhoneChromeProvider>
          {/* eslint-disable-next-line jsx-a11y/aria-role -- role is a component prop, not an ARIA role */}
          <ClubhouseMarker role="coach">
            <div className="ch-root" data-ui="clubhouse">
              <Ask load={load} chat={fakeChat().hook} />
            </div>
          </ClubhouseMarker>
        </PhoneChromeProvider>
      </ToastProvider>
    </LazyMotion>
  );
  const main = () => document.querySelector('main.ch-ask')!;

  it('the chat, a thread and the frame states all wear the one design', () => {
    const view = render(lookTree(ready()));
    expect(main().classList.contains('ch-ask-a')).toBe(true);
    view.rerender(lookTree(ready({ thread: { id: 'c-putting', title: 'Putting inside 6 feet', messages: ASK_MSGS_ANSWER } })));
    expect(main().classList.contains('ch-ask-a')).toBe(true);
    view.rerender(lookTree({ status: 'failed' }));
    expect(main().classList.contains('ch-ask-a')).toBe(true);
    view.rerender(lookTree({ status: 'noRoster', teamName: 'Finley University' }));
    expect(main().classList.contains('ch-ask-a')).toBe(true);
  });

  it('keeps the composer and its home placeholder, “Ask about your team”', () => {
    render(lookTree(ready()));
    expect(box().placeholder).toBe('Ask about your team');
    expect(main().querySelector('.ch-ask-cmp .ch-ask-cmp__send')).not.toBeNull();
  });
});

describe('CoachHelm Ask option A, step 2: the phone home', () => {
  const homeTree = (load: ChAskLoad, fake: Fake) => (
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <PhoneChromeProvider>
          {/* eslint-disable-next-line jsx-a11y/aria-role -- role is a component prop, not an ARIA role */}
          <ClubhouseMarker role="coach">
            <div className="ch-root" data-ui="clubhouse">
              <Ask load={load} chat={fake.hook} />
            </div>
          </ClubhouseMarker>
        </PhoneChromeProvider>
      </ToastProvider>
    </LazyMotion>
  );

  /** The sheet the home’s one line opens (RD-010). */
  const openSheet = async () => {
    await userEvent.click(document.querySelector<HTMLButtonElement>('button.ch-aka-line')!);
    return within(document.querySelector<HTMLElement>('dialog.ch-ak-line')!);
  };
  /** The questions that rise when the box is tapped with nothing in it. */
  const tapBox = async () => {
    await userEvent.click(box());
    return within(screen.getByRole('list', { name: 'Questions to start with' })).getAllByRole('button');
  };

  it('on the desk (step 10): the page is option A’s, the composer in it, and one line under it', () => {
    render(homeTree(ready(), fakeChat()));
    expect(document.querySelector('.ch-ak-home')).toBeNull();
    expect(document.querySelector('.ch-aka-home.is-desk .ch-aka-home__box .ch-ask-cmp')).not.toBeNull();
    expect(document.querySelector('.ch-aka-line')!.textContent).toBe('3 things worth a look');
    expect(document.querySelector('.ch-aka-cards, .ch-aka-qs')).toBeNull();
  });

  it('on the phone: the greeting and one line; a tap on the box brings the questions, and typing takes them away', async () => {
    phoneState.on = true;
    render(homeTree(ready({ firstName: 'Maya' }), fakeChat()));
    expect(screen.getByRole('heading', { level: 2 }).textContent).toMatch(/^Good (morning|afternoon|evening), Maya\.$/);
    expect(screen.queryByRole('list', { name: 'Questions to start with' })).toBeNull();
    const starters = (await tapBox()).filter((b) => !b.classList.contains('is-resume'));
    expect(starters.length).toBe(PREVIEW_ASK_DATA.suggestions.slice(0, 4).length);
    expect(starters[0]!.textContent).toBe(PREVIEW_ASK_DATA.suggestions[0]!.text);
    await userEvent.type(box(), 'B');
    expect(screen.queryByRole('list', { name: 'Questions to start with' })).toBeNull();
  });

  it('a line of what changed leads with its figure in its tone and asks its own question', async () => {
    phoneState.on = true;
    const fake = fakeChat();
    render(homeTree(ready(), fake));
    const sheet = await openSheet();
    const lines = within(sheet.getByRole('list', { name: '3 things worth a look' })).getAllByRole('button');
    expect(lines.map((b) => (b.querySelector('.ch-aka-cards__fig b .ch-sr-only') ?? b.querySelector('.ch-aka-cards__fig b'))?.textContent ?? null)).toEqual(['58%', '3', '2']);
    expect(lines.map((b) => b.querySelector('.ch-aka-cards__fig')!.getAttribute('data-tone'))).toEqual(['loss', 'gain', 'loss']);
    await userEvent.click(lines[1]!);
    expect(fake.calls.send).toHaveBeenCalledWith('What is behind Theo Marchetti’s last three rounds?');
  });

  it('a starter question sends as it reads', async () => {
    phoneState.on = true;
    const fake = fakeChat();
    render(homeTree(ready(), fake));
    await userEvent.click((await tapBox())[0]!);
    expect(fake.calls.send).toHaveBeenCalledWith(PREVIEW_ASK_DATA.suggestions[0]!.text);
  });

  it('no first name: the greeting says Coach', () => {
    phoneState.on = true;
    render(homeTree(ready({ firstName: undefined }), fakeChat()));
    expect(screen.getByRole('heading', { level: 2 }).textContent).toMatch(/, Coach\.$/);
  });

  it('a pulse that did not load: nothing opens, and the line says why', () => {
    phoneState.on = true;
    render(homeTree(ready({ pulse: null, firstName: 'Maya' }), fakeChat()));
    expect(screen.getByRole('heading', { level: 2 }).textContent).toMatch(/, Maya\.$/);
    expect(document.querySelector('p.ch-aka-line')!.textContent).toBe('I couldn’t check what’s new just now.');
  });

  it('first time: the sheet says what is done and what is left, with links that go somewhere, and the starters need no stats', async () => {
    phoneState.on = true;
    render(homeTree(ready({ ...PREVIEW_ASK_NOROUNDS, firstName: 'Maya' }), fakeChat()));
    expect(screen.getByRole('heading', { level: 2 }).textContent).toMatch(/, Maya\.$/);
    expect((await tapBox()).map((b) => b.querySelector('b')!.textContent)).toEqual(['What can you do?', 'Plan a first practice', 'How do players log a round?']);
    const sheet = await openSheet();
    // RD-010: the sheet is headed by what is left, not by a greeting.
    expect(sheet.getByRole('heading', { name: 'Two steps and I can start' })).toBeInTheDocument();
    const meter = sheet.getByRole('progressbar', { name: 'Setup' });
    expect(meter).toHaveAttribute('aria-valuenow', '1');
    expect(meter).toHaveAttribute('aria-valuemax', '3');
    expect(sheet.getByRole('link', { name: 'Log: Log the first round' })).toHaveAttribute('href', '/golf/dashboard/rounds/new');
    expect(sheet.getByRole('link', { name: 'Add: Add this week’s schedule' })).toHaveAttribute('href', '/golf/dashboard/calendar?new=1');
    expect(sheet.queryByRole('link', { name: /Add your roster/ })).toBeNull();
    expect(sheet.queryByRole('list', { name: /worth a look/ })).toBeNull();
  });

  // 21 Dec 2026: this pinned "a player never gets option A's home", from when the design was the coach's alone. The player's page wears
  // the same look now, so what is pinned is what the old test protected: nothing of the team's is on it, whatever the read holds.
  it('a player gets option A’s home with none of the team’s things on it', async () => {
    phoneState.on = true;
    const { container } = render(homeTree(ready({ role: 'player', firstName: 'Jonah', allowance: 'plenty' }), fakeChat()));
    await tapBox();
    const page = document.querySelector('.ch-aka-home')!;
    expect(page.textContent).not.toContain('your coaches see this');
    expect(screen.queryByRole('region', { name: /worth a look/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Back to/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Chats|Chat settings/ })).toBeNull();
    const sheet = await openSheet();
    expect(sheet.getByText(/This chat isn’t saved: once you leave the page, it’s gone\./)).toBeInTheDocument();
    expect(sheet.queryByRole('list', { name: /worth a look/ })).toBeNull();
    for (const p of PREVIEW_ASK_DATA.players) if (!p.name.startsWith('Jonah')) expect(container.textContent).not.toContain(p.name);
  });

  it('on the phone, typing says what will be read in the page’s own line and adds nothing to the box', async () => {
    phoneState.on = true;
    render(homeTree(ready(), fakeChat()));
    // RD-010: the open screen has no scope line; it appears above the box with the first words.
    const line = () => document.querySelector('.ch-ask-dock > .ch-aka-qs__scope')?.textContent;
    expect(line()).toBeUndefined();
    await userEvent.type(box(), 'How is Jonah doing');
    expect(document.querySelector('.ch-ak-cscope')).toBeNull();
    expect(line()).toMatch(/^Reading .*Jonah/);
  });
});

/** coachhelm-32: a draft opened on a phone covers the page, so Back is how a coach expects to leave it. */
describe('Back with a draft open on a phone', () => {
  const open = async () => {
    phoneState.on = true;
    render(tree(ready({ thread: { id: 'c-1', title: 'Eli', messages: ASK_MSGS_ANSWER } as never }), fakeChat()));
    const before = window.location.href;
    await userEvent.click(screen.getByRole('button', { name: 'stub draft' }));
    expect(screen.getByRole('heading', { name: 'Eli, October' })).toBeTruthy();
    return before;
  };

  it('closes the draft and leaves Ask where it was', async () => {
    const before = await open();
    act(() => window.history.back());
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Eli, October' })).toBeNull());
    expect(screen.getByTestId('thread')).toBeTruthy();
    expect(window.location.href).toBe(before);
  });

  it.each([
    ['an answer is still on its way', true, true],
    ['the phone is offline', false, false],
  ])('Publish that cannot go out (%s) leaves the draft open, not closed with nothing sent', async (_why, busy, online) => {
    phoneState.on = true;
    setOnline(online);
    try {
      const chat = fakeChat({ messages: ASK_MSGS_ANSWER, busy });
      render(tree(ready({ thread: { id: 'c-1', title: 'Eli', messages: ASK_MSGS_ANSWER } as never }), chat));
      await userEvent.click(screen.getByRole('button', { name: 'stub draft' }));
      const publish = await screen.findByRole('button', { name: 'Publish…' });
      expect((publish as HTMLButtonElement).disabled).toBe(busy);
      await userEvent.click(publish);
      expect(chat.calls.send).not.toHaveBeenCalled();
      expect(screen.getByRole('heading', { name: 'Eli, October' })).toBeTruthy();
    } finally {
      setOnline(true);
    }
  });

  it('Publish that goes out sends once and closes the draft', async () => {
    phoneState.on = true;
    const chat = fakeChat({ messages: ASK_MSGS_ANSWER });
    render(tree(ready({ thread: { id: 'c-1', title: 'Eli', messages: ASK_MSGS_ANSWER } as never }), chat));
    await userEvent.click(screen.getByRole('button', { name: 'stub draft' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Publish…' }));
    expect(chat.calls.send).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Eli, October' })).toBeNull());
  });

  it('closing it from its own button takes the step back off, so the next Back leaves Ask as before', async () => {
    const start = window.history.state as unknown;
    await open();
    expect(window.history.state).toMatchObject({ chPhone: 1 });
    await userEvent.click(screen.getByRole('button', { name: /^(Back to )?Ask$/ }));
    await waitFor(() => expect(window.history.state).toEqual(start));
    expect(screen.getByTestId('thread')).toBeTruthy();
  });
});
