import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useRouter } from 'next/navigation';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import type { ContextType, MouseEvent, ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.unmock('next/navigation');

const { pageHeld } = vi.hoisted(() => ({ pageHeld: vi.fn((_href: string) => false) }));
vi.mock('../../lib/held-page', () => ({ pageHeld }));

import { refusedMoves } from '../../lib/refused-move';
import { chMoveOver, chMoveUnderWay, chNavCommitted, chNavHeld, chNavOnceReset, useNavOnce, usePushOnce } from '../../lib/nav-once';
import { OfflineNav } from '../offline-nav';
import { ToastProvider } from '../../ui/Toast';

/**
 * every-page-01: with no network, a tap on a tab, a row or a button that opens a page made Next's router give up on the
 * page's data and load the address as a new document, which replaces the running app with the phone's offline page.
 */
const LINE = 'You’re offline';
const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn(), back: vi.fn(), forward: vi.fn() };
let online = true;

beforeEach(() => {
  online = true;
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online);
  window.history.replaceState(null, '', '/golf/dashboard/stats');
  pageHeld.mockReset().mockReturnValue(false);
  for (const f of Object.values(router)) f.mockReset();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function mount(children: ReactNode) {
  return render(
    <AppRouterContext.Provider value={router as unknown as ContextType<typeof AppRouterContext>}>
      <div data-ui="clubhouse">
        <ToastProvider>
          <OfflineNav>{children}</OfflineNav>
        </ToastProvider>
      </div>
    </AppRouterContext.Provider>,
  );
}

/** Clicks and says whether the browser (and Next's Link, which reads the same mark) would still open the link. */
function opens(el: HTMLElement, init: MouseEventInit = {}): boolean {
  let open = true;
  const last = (e: Event) => {
    open = !e.defaultPrevented;
    if (open) e.preventDefault();
  };
  window.addEventListener('click', last, { once: true });
  fireEvent.click(el, { button: 0, ...init });
  act(() => void vi.advanceTimersByTime(20));
  return open;
}
const said = () => screen.queryAllByText(LINE).length > 0;

describe('a tap on a link with no network (every-page-01, CH-1914)', () => {
  it('keeps the page on screen and says why', () => {
    mount(<a href="/golf/dashboard/roster">Roster</a>);
    online = false;
    expect(opens(screen.getByText('Roster'))).toBe(false);
    expect(said()).toBe(true);
    expect(location.pathname).toBe('/golf/dashboard/stats');
  });

  it('says it once however often the link is tapped', () => {
    mount(<a href="/golf/dashboard/roster">Roster</a>);
    online = false;
    opens(screen.getByText('Roster'));
    opens(screen.getByText('Roster'));
    act(() => void vi.advanceTimersByTime(600));
    expect(document.querySelectorAll('[data-ch-code="CH-1914"]')).toHaveLength(1);
  });

  it('opens a page the app already holds', () => {
    pageHeld.mockImplementation((href) => href === '/golf/dashboard/roster?view=list');
    mount(<a href="/golf/dashboard/roster?view=list">Roster</a>);
    online = false;
    expect(opens(screen.getByText('Roster'))).toBe(true);
    expect(said()).toBe(false);
  });

  it('leaves every link alone while there is a network', () => {
    mount(<a href="/golf/dashboard/roster">Roster</a>);
    expect(opens(screen.getByText('Roster'))).toBe(true);
    expect(said()).toBe(false);
  });

  it('leaves alone what is no page move: this page, a part of it, a new tab, a file, another site, a call', () => {
    mount(
      <>
        <a href="/golf/dashboard/stats">Same</a>
        <a href="#ch-content">Skip</a>
        <a href="/golf/dashboard/roster" target="_blank" rel="noreferrer">New tab</a>
        <a href="/file.csv" download>File</a>
        <a href="https://example.com/x">Site</a>
        <a href="tel:+15550100">Call</a>
      </>,
    );
    online = false;
    for (const name of ['Same', 'Skip', 'New tab', 'File', 'Site', 'Call']) expect(opens(screen.getByText(name)), name).toBe(true);
    expect(opens(screen.getByText('Same'), { metaKey: true })).toBe(true);
    expect(said()).toBe(false);
  });

  it('says nothing when the link does its own thing in place (a row that opens a panel)', () => {
    const open = vi.fn((e: MouseEvent) => e.preventDefault());
    mount(<a href="/golf/dashboard/roster" onClick={open}>Row</a>);
    online = false;
    opens(screen.getByText('Row'));
    expect(open).toHaveBeenCalledTimes(1);
    expect(said()).toBe(false);
  });
});

describe('a page move in code', () => {
  it('is on its way until the page comes, so a pop up closing with it leaves the history alone', () => {
    function Open() {
      const r = useRouter();
      return <button type="button" onClick={() => r.push('/golf/dashboard/roster')}>push</button>;
    }
    mount(<Open />);
    expect(chMoveUnderWay()).toBe(false);
    fireEvent.click(screen.getByText('push'));
    expect(chMoveUnderWay()).toBe(true);
    act(() => void vi.advanceTimersByTime(3000));
    expect(chMoveUnderWay()).toBe(true);
    chNavCommitted();
    expect(chMoveUnderWay()).toBe(false);
  });

  it('refused with no network is not on its way', () => {
    function Open() {
      const r = useRouter();
      return <button type="button" onClick={() => r.push('/golf/dashboard/roster')}>push</button>;
    }
    mount(<Open />);
    online = false;
    fireEvent.click(screen.getByText('push'));
    expect(chMoveUnderWay()).toBe(false);
  });

  it('refused through the once-only push, it is not on its way either, so Back works at once', () => {
    chNavOnceReset();
    function Open() {
      const push = usePushOnce(useRouter());
      return <button type="button" onClick={() => push('/golf/dashboard/roster')}>push</button>;
    }
    mount(<Open />);
    online = false;
    fireEvent.click(screen.getByText('push'));
    expect(router.push).not.toHaveBeenCalled();
    expect(chMoveUnderWay()).toBe(false);
  });

  it('a link that opened a pop up instead starts nothing', () => {
    chNavOnceReset();
    function Page() {
      useNavOnce('/golf/dashboard/stats', '');
      return <a href="/golf/dashboard/roster">Roster</a>;
    }
    mount(<Page />);
    const click = (popUp: boolean) => {
      // What React does on a real click: the pop up opens, and says so, before the click leaves the document.
      const heard = (e: Event) => {
        e.preventDefault();
        if (popUp) chMoveOver();
      };
      document.addEventListener('click', heard, { once: true });
      fireEvent.click(screen.getByText('Roster'), { button: 0, detail: 1 });
    };
    click(true);
    expect(chMoveUnderWay()).toBe(false);
    expect(chNavHeld()).toBe(false);
    click(false);
    expect(chMoveUnderWay()).toBe(true);
    chNavOnceReset();
  });
});

describe('a page move in code with no network (every-page-01, CH-1914)', () => {
  function Buttons() {
    const r = useRouter();
    return (
      <>
        <button type="button" onClick={() => r.push('/golf/dashboard/roster')}>push</button>
        <button type="button" onClick={() => r.replace('/golf/dashboard/stats?window=30')}>replace</button>
        <button type="button" onClick={() => r.push('/golf/dashboard/stats#top')}>hash</button>
        <button type="button" onClick={() => r.refresh()}>refresh</button>
        <button type="button" onClick={() => r.back()}>back</button>
      </>
    );
  }
  const tap = (name: string) => {
    fireEvent.click(screen.getByText(name));
    act(() => void vi.advanceTimersByTime(20));
  };

  it('counts a refused move, so the back swipe knows nothing is coming', () => {
    mount(<Buttons />);
    tap('push');
    const before = refusedMoves();
    online = false;
    tap('push');
    expect(refusedMoves()).toBe(before + 1);
    expect(router.push).toHaveBeenCalledTimes(1);
  });

  it('refuses a push and a replace, and says why', () => {
    mount(<Buttons />);
    online = false;
    tap('push');
    expect(router.push).not.toHaveBeenCalled();
    expect(said()).toBe(true);
    tap('replace');
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('skips a refresh without a word: the page on screen stays', () => {
    mount(<Buttons />);
    online = false;
    tap('refresh');
    expect(router.refresh).not.toHaveBeenCalled();
    expect(said()).toBe(false);
  });

  it('lets through a held page, a part of this page and Back', () => {
    mount(<Buttons />);
    online = false;
    tap('hash');
    tap('back');
    pageHeld.mockReturnValue(true);
    tap('push');
    expect(router.push.mock.calls.map((c) => c[0])).toEqual(['/golf/dashboard/stats#top', '/golf/dashboard/roster']);
    expect(router.back).toHaveBeenCalledTimes(1);
    expect(said()).toBe(false);
  });

  it('is the plain router while there is a network', () => {
    mount(<Buttons />);
    for (const name of ['push', 'replace', 'refresh']) tap(name);
    expect(router.push).toHaveBeenCalledWith('/golf/dashboard/roster');
    expect(router.replace).toHaveBeenCalledWith('/golf/dashboard/stats?window=30');
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });
});
