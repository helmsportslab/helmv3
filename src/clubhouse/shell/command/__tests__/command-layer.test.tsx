import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useEffect } from 'react';
import { LazyMotion, domAnimation } from 'motion/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import '../../../__tests__/dialog-polyfill';
import { CommandLayer, glassSearch, shortcutsSheet } from '../CommandLayer';
import { CH_ONE_KEY_STORAGE_KEY, readOneKey, resetOneKey, setOneKey } from '../one-key';
import type { ChPaletteEventRead, ChPerson } from '../commands';
import { clearPeople, publishPeople, usePeople } from '../people';
import { resetRecent } from '../recent';

// Both are fetched apart from the page (lib/later.ts); a person has them by the time the page has sat idle.
beforeAll(async () => {
  await Promise.all([glassSearch.load(), shortcutsSheet.load()]);
});

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, replace: vi.fn(), prefetch: vi.fn(), back: vi.fn(), refresh: vi.fn() }), usePathname: () => '/golf/dashboard' }));
vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('@/hooks/golf/use-appearance-preferences', () => ({ useAppearancePreferences: () => ({ showAnimations: false }) }));
// The real loader is a server action; each test hands CommandLayer its own (loadPeople).
vi.mock('../../../data/palette-people', () => ({ getPalettePeople: vi.fn(async () => null), getPaletteEvents: vi.fn(async () => ({ list: [], whole: true })) }));
// The iOS app or a browser: Cmd or Ctrl and 1 to 9 are bound only in the app (decision 13).
const native = { on: false };
vi.mock('@/lib/utils/capacitor', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/utils/capacitor')>()), isNativeApp: () => native.on }));

let desktop = true;
beforeAll(() => {
  // cmdk brings the highlighted row into view; jsdom has no scrollIntoView or ResizeObserver.
  Object.defineProperty(Element.prototype, 'scrollIntoView', { value: vi.fn(), configurable: true, writable: true });
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

beforeEach(() => {
  desktop = true;
  native.on = false;
  push.mockClear();
  window.sessionStorage.clear();
  window.localStorage.removeItem(CH_ONE_KEY_STORAGE_KEY);
  resetOneKey();
  resetRecent();
  clearPeople();
  vi.mocked(window.matchMedia).mockImplementation(
    (query: string) =>
      ({ matches: query.includes('hover: hover') ? desktop : false, media: query, onchange: null, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn() }) as unknown as MediaQueryList,
  );
});
afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

/** A palette People loader that answers with `list` (the server action's stand-in). */
const loaderOf = (list: { id: string; name: string }[] | null) => vi.fn(async () => list);
/** Lets the palette's People load settle after it opens. */
const settle = () => act(async () => {});

function mount(role: 'coach' | 'player' = 'coach', extra: React.ReactNode = null, loadPeople: () => Promise<readonly ChPerson[] | null> = loaderOf([]), loadEvents?: () => Promise<ChPaletteEventRead | null>) {
  return render(
    <LazyMotion features={domAnimation}>
      <div className="ch-root" data-ui="clubhouse">
        <main id="ch-canvas">{extra}</main>
        <CommandLayer role={role} pathname="/golf/dashboard" userId="u1" teamId="t1" loadPeople={loadPeople} loadEvents={loadEvents} />
      </div>
    </LazyMotion>,
  );
}

const key = (k: string, init: KeyboardEventInit = {}, target: Element | Window = window) => act(() => void fireEvent.keyDown(target, { key: k, ...init }));
const palette = () => screen.getByRole('dialog', { name: 'Search Clubhouse' });
const search = (value: string) => fireEvent.change(within(palette()).getByRole('combobox'), { target: { value } });
// A row's label in the glass search: a tile's or a row's name, or the person's name on the top hit card.
const options = () => within(palette()).queryAllByRole('option').map((o) => o.querySelector('.ch-gl-tile > b, .ch-gl-tx > b, .ch-gl-hit__m > b')?.textContent);

describe('the palette (Cmd or Ctrl K)', () => {
  it('opens on Cmd K and on Ctrl K, with Go to for the role, and closes on the same chord', () => {
    mount();
    expect(screen.queryByRole('dialog', { hidden: true })).toBeNull();
    key('k', { metaKey: true });
    expect(palette()).toBeInTheDocument();
    expect(options()).toContain('Roster');
    key('k', { metaKey: true });
    expect(screen.queryByRole('dialog', { name: 'Search Clubhouse' })).toBeNull();
    key('k', { ctrlKey: true });
    expect(palette()).toBeInTheDocument();
  });

  it('opens from inside a text field, which is the one shortcut that does', () => {
    mount('coach', <input aria-label="Notes" />);
    const field = screen.getByLabelText('Notes');
    field.focus();
    key('k', { metaKey: true }, field);
    expect(palette()).toBeInTheDocument();
  });

  it('never lists a coach-only action to a player, nor a player-only one to a coach', () => {
    mount('coach');
    key('k', { metaKey: true });
    search('new');
    const coach = options();
    expect(coach).toEqual(expect.arrayContaining(['New event', 'New message', 'New qualifier']));
    expect(coach).not.toContain('New round');
    cleanup();

    mount('player');
    key('k', { metaKey: true });
    search('new');
    const player = options();
    expect(player).toEqual(expect.arrayContaining(['New round', 'New message']));
    for (const coachOnly of ['New event', 'New qualifier', 'Post announcement']) expect(player).not.toContain(coachOnly);
  });

  it('finds each role\'s own sections (nothing typed shows the Jump to tiles)', () => {
    mount('player');
    key('k', { metaKey: true });
    for (const s of ['Rounds', 'Classes', 'Home']) {
      search(s.toLowerCase());
      expect(options()).toContain(s);
    }
    search('recruiting');
    expect(options()).not.toContain('Recruiting');
  });

  it('finds a coach\'s players by name, and never lists a player\'s teammates', () => {
    publishPeople([{ id: 'p1', name: 'Jonah Okafor', detail: 'Sophomore' }, { id: 'p2', name: 'Sofia Alvarez' }]);
    mount('coach');
    key('k', { metaKey: true });
    search('jo');
    expect(options()).toEqual(['Jonah Okafor']);
    fireEvent.click(within(palette()).getByRole('option', { name: /Jonah Okafor/ }));
    expect(push).toHaveBeenCalledWith('/golf/dashboard/stats?player=p1', { scroll: false });
    cleanup();

    mount('player');
    key('k', { metaKey: true });
    search('jo');
    expect(options()).not.toContain('Jonah Okafor');
  });

  it('goes where a row says, and shows each section\'s shortcut', () => {
    mount('coach');
    key('k', { metaKey: true });
    const roster = within(palette()).getByRole('option', { name: /Roster/ });
    expect(roster.textContent).toMatch(/GR$/);
    fireEvent.click(roster);
    expect(push).toHaveBeenCalledWith('/golf/dashboard/roster', { scroll: false });
  });

  it('says nothing matched and offers the nearest section, which Enter takes', async () => {
    mount('coach');
    key('k', { metaKey: true });
    await settle();
    search('rostr');
    expect(options()[0]).toBe('Roster');
    search('zzzqxw');
    expect(within(palette()).getByRole('status').textContent).toMatch(/No matches for “zzzqxw”/);
    // Players were read as it opened (decision 16), so it no longer sends the coach to the Roster first.
    expect(within(palette()).getByRole('status').textContent).not.toMatch(/Roster|your players/i);
    expect(within(palette()).queryAllByRole('option')).toHaveLength(0);
  });

  it('while a coach\'s players are on their way, a search says so quietly, under results or in the no-match line, and stops once they land', async () => {
    let answer: (list: { id: string; name: string }[]) => void = () => {};
    mount('coach', null, vi.fn(() => new Promise<{ id: string; name: string }[]>((done) => (answer = done))));
    key('k', { metaKey: true });
    // Nothing typed: the launcher shows no People, so nothing waits.
    expect(within(palette()).queryByText('Looking up your players…')).toBeNull();
    search('rost');
    expect(options()).toContain('Roster');
    expect(within(palette()).getByRole('status').textContent).toBe('Looking up your players…');
    // The glass search holds "no matches" until the players are here: only the wait is said.
    search('zzzqxw');
    expect(within(palette()).getByRole('status').textContent).toBe('Looking up your players…');
    expect(within(palette()).queryByText(/No matches/)).toBeNull();
    await act(async () => answer([{ id: 'p1', name: 'Mae Lindqvist' }]));
    expect(within(palette()).queryByText('Looking up your players…')).toBeNull();
    search('mae');
    expect(options()).toContain('Mae Lindqvist');
    expect(within(palette()).queryByRole('status')).toBeNull();
  });

  it('players that didn\'t load are said in a search, and the next opening asks again', async () => {
    const load = vi.fn<() => Promise<{ id: string; name: string }[] | null>>().mockResolvedValueOnce(null).mockResolvedValueOnce([{ id: 'p1', name: 'Mae Lindqvist' }]);
    mount('coach', null, load);
    key('k', { metaKey: true });
    await settle();
    search('mae');
    expect(within(palette()).getByRole('status').textContent).toBe('Your players didn’t load.');
    key('k', { metaKey: true });
    key('k', { metaKey: true });
    await settle();
    expect(load).toHaveBeenCalledTimes(2);
    search('mae');
    expect(options()).toContain('Mae Lindqvist');
    expect(within(palette()).queryByText(/didn’t load/)).toBeNull();
  });

  it('a failed read says nothing once the Roster has published players to search', async () => {
    publishPeople([{ id: 'r1', name: 'Mae Lindqvist', detail: 'Junior' }]);
    mount('coach', null, vi.fn(async () => null));
    key('k', { metaKey: true });
    await settle();
    search('mae');
    expect(options()).toContain('Mae Lindqvist');
    expect(within(palette()).queryByText(/didn’t load/)).toBeNull();
  });

  it('a player\'s search never waits on players', () => {
    mount('player');
    key('k', { metaKey: true });
    search('zzzqxw');
    expect(within(palette()).getByRole('status').textContent).not.toMatch(/your players/i);
  });

  it('draws the new-event key only where it works, on Home', () => {
    mount('coach');
    key('k', { metaKey: true });
    search('new event');
    const row = within(palette()).getByRole('option', { name: /New event/ });
    expect(row.textContent).toMatch(/N$/);
  });
});

describe('people read when the palette opens, before Roster opens (owner, decision 16)', () => {
  const SHELL = [{ id: 's1', name: 'Mae Lindqvist' }, { id: 's2', name: 'Theo Barros' }];

  it('a coach finds a player cold, from the names read on opening, and opens their stats', async () => {
    const load = loaderOf(SHELL);
    mount('coach', null, load);
    expect(load).not.toHaveBeenCalled();
    key('k', { metaKey: true });
    await settle();
    expect(load).toHaveBeenCalledTimes(1);
    search('lindqvist');
    expect(options()).toEqual(['Mae Lindqvist']);
    fireEvent.click(within(palette()).getByRole('option', { name: /Mae Lindqvist/ }));
    expect(push).toHaveBeenCalledWith('/golf/dashboard/stats?player=s1', { scroll: false });
  });

  it('a player never reads them', async () => {
    let seen: readonly unknown[] = ['unset'];
    function Probe() {
      seen = usePeople();
      return null;
    }
    const load = loaderOf(SHELL);
    mount('player', <Probe />, load);
    expect(seen).toEqual([]);
    key('k', { metaKey: true });
    await settle();
    expect(load).not.toHaveBeenCalled();
    search('mae');
    expect(options()).not.toContain('Mae Lindqvist');
  });

  it('a page\'s own list wins over the seed, whether it publishes before or after', async () => {
    publishPeople([{ id: 'r1', name: 'Mae Lindqvist', detail: 'Junior' }]);
    mount('coach', null, loaderOf(SHELL));
    key('k', { metaKey: true });
    await settle();
    search('theo');
    expect(options()).not.toContain('Theo Barros');
    cleanup();
    clearPeople();

    mount('coach', null, loaderOf(SHELL));
    act(() => publishPeople([{ id: 'r1', name: 'Mae Lindqvist', detail: 'Junior' }]));
    key('k', { metaKey: true });
    await settle();
    search('theo');
    expect(options()).not.toContain('Theo Barros');
    search('mae');
    expect(within(palette()).getByRole('option', { name: /Mae Lindqvist/ })).toHaveTextContent('Junior');
  });
});

describe('the lists the search reads as it opens: said when they fail, read again when they are old', () => {
  const EVENT = { id: '5f3b2c1d-0a9e-4b8c-8d7f-6e5a4b3c2d10', name: 'Fall Invitational', kind: 'tournament' as const, date: '2030-10-02' };
  const again = () => fireEvent.click(within(palette()).getByRole('option', { name: 'Try again' }));

  it('says it is still loading events, and never "No matches", until they are here', async () => {
    let answer: (r: ChPaletteEventRead) => void = () => {};
    mount('coach', null, loaderOf([]), () => new Promise((done) => (answer = done)));
    key('k', { metaKey: true });
    await settle();
    search('fall inv');
    expect(within(palette()).getByRole('status').textContent).toBe('Still loading events');
    expect(within(palette()).queryByText(/No matches/)).toBeNull();
    await act(async () => answer({ list: [EVENT], whole: true }));
    expect(options()).toContain('Fall Invitational');
    expect(within(palette()).queryByRole('status')).toBeNull();
  });

  it('events that didn\'t load are said, never "No matches", and Try again reads them', async () => {
    const load = vi.fn<() => Promise<ChPaletteEventRead | null>>().mockResolvedValueOnce(null).mockResolvedValueOnce({ list: [EVENT], whole: true });
    mount('coach', null, loaderOf([]), load);
    key('k', { metaKey: true });
    await settle();
    search('fall inv');
    expect(within(palette()).getByRole('status').textContent).toBe('Events didn’t load.');
    expect(within(palette()).queryByText(/No matches/)).toBeNull();
    again();
    await settle();
    expect(load).toHaveBeenCalledTimes(2);
    expect(options()).toContain('Fall Invitational');
    expect(within(palette()).queryByText(/didn’t load/)).toBeNull();
  });

  it('when one of the two event lists didn\'t come, what came is found and the rest is said', async () => {
    mount('coach', null, loaderOf([]), async () => ({ list: [EVENT], whole: false }));
    key('k', { metaKey: true });
    await settle();
    search('fall inv');
    expect(options()).toContain('Fall Invitational');
    expect(within(palette()).getByRole('status').textContent).toBe('Events didn’t load.');
  });

  it('both failing is one line, with one Try again for both', async () => {
    const people = vi.fn<() => Promise<ChPerson[] | null>>().mockResolvedValueOnce(null).mockResolvedValueOnce([{ id: 'p1', name: 'Mae Lindqvist' }]);
    const events = vi.fn<() => Promise<ChPaletteEventRead | null>>().mockResolvedValueOnce(null).mockResolvedValueOnce({ list: [], whole: true });
    mount('coach', null, people, events);
    key('k', { metaKey: true });
    await settle();
    search('mae');
    expect(within(palette()).getByRole('status').textContent).toBe('Your players and events didn’t load.');
    again();
    await settle();
    expect([people.mock.calls.length, events.mock.calls.length]).toEqual([2, 2]);
    expect(options()).toContain('Mae Lindqvist');
  });

  /** Opens the search, with `minutes` gone by on the clock since it was last read. */
  const openAt = async (minutes: number) => {
    vi.spyOn(Date, 'now').mockReturnValue(1_900_000_000_000 + minutes * 60_000);
    key('k', { metaKey: true });
    await settle();
  };
  afterEach(() => vi.restoreAllMocks());

  it('a player approved after the page opened is found at an opening a minute later, and not asked for before', async () => {
    const load = vi.fn<() => Promise<ChPerson[] | null>>().mockResolvedValueOnce([{ id: 'a', name: 'Mae Lindqvist' }]).mockResolvedValue([{ id: 'a', name: 'Mae Lindqvist' }, { id: 'b', name: 'Theo Barros' }]);
    vi.spyOn(Date, 'now').mockReturnValue(1_900_000_000_000);
    mount('coach', null, load);
    await openAt(0);
    key('k', { metaKey: true });
    await openAt(0.5);
    expect(load).toHaveBeenCalledTimes(1);
    key('k', { metaKey: true });
    await openAt(2);
    expect(load).toHaveBeenCalledTimes(2);
    search('theo');
    expect(options()).toContain('Theo Barros');
  });

  it('a newer read outlives a list the Roster published long ago, and keeps the class it gave each player', async () => {
    const load = vi.fn<() => Promise<ChPerson[] | null>>().mockResolvedValue([{ id: 'a', name: 'Mae Lindqvist' }, { id: 'b', name: 'Theo Barros' }]);
    vi.spyOn(Date, 'now').mockReturnValue(1_900_000_000_000);
    publishPeople([{ id: 'a', name: 'Mae Lindqvist', detail: 'Junior' }]);
    mount('coach', null, load);
    await openAt(2);
    search('theo');
    expect(options()).toContain('Theo Barros');
    search('mae');
    expect(within(palette()).getByRole('option', { name: /Mae Lindqvist/ })).toHaveTextContent('Junior');
  });

  it('a later read that fails keeps the list it has and says nothing', async () => {
    const load = vi.fn<() => Promise<ChPerson[] | null>>().mockResolvedValueOnce([{ id: 'a', name: 'Mae Lindqvist' }]).mockResolvedValue(null);
    vi.spyOn(Date, 'now').mockReturnValue(1_900_000_000_000);
    mount('coach', null, load);
    await openAt(0);
    key('k', { metaKey: true });
    await openAt(2);
    expect(load).toHaveBeenCalledTimes(2);
    search('mae');
    expect(options()).toContain('Mae Lindqvist');
    expect(within(palette()).queryByText(/didn’t load/)).toBeNull();
  });

  it('an inactive player is found, and says so', async () => {
    mount('coach', null, vi.fn(async () => [{ id: 'a', name: 'Mae Lindqvist', detail: 'Inactive' }]));
    key('k', { metaKey: true });
    await settle();
    search('mae');
    expect(within(palette()).getByRole('option', { name: /Mae Lindqvist/ })).toHaveTextContent('Inactive');
  });
});

const COACH = 'coach' as const;
describe('people across a team switch', () => {
  /** A page that publishes the players it loaded, in an effect, as the Roster does. */
  function Page({ names }: { names: string[] }) {
    useEffect(() => publishPeople(names.map((n, i) => ({ id: `p${i}`, name: n }))), [names]);
    return null;
  }
  const tree = (teamId: string, names: string[], loadPeople = loaderOf(null), userId = 'u1') => (
    <LazyMotion features={domAnimation}>
      <div className="ch-root" data-ui="clubhouse">
        {names.length > 0 && <Page names={names} />}
        <CommandLayer role={COACH} pathname="/golf/dashboard/roster" userId={userId} teamId={teamId} loadPeople={loadPeople} />
      </div>
    </LazyMotion>
  );

  it('drops the old team\'s names when the team changes, and keeps the new team\'s page publish', () => {
    const one = ['Jonah Okafor'];
    const two = ['Priya Natarajan'];
    const { rerender } = render(tree('t1', one));
    rerender(tree('t2', two));
    key('k', { metaKey: true });
    search('pri');
    expect(options()).toContain('Priya Natarajan');
    search('jon');
    expect(options()).not.toContain('Jonah Okafor');
  });

  it('a team switch drops the old team\'s names, and a Roster list published on the old team, for the new team\'s', async () => {
    const { rerender } = render(tree('t1', ['Jonah Okafor'], loaderOf([{ id: 'a', name: 'Jonah Okafor' }])));
    key('k', { metaKey: true });
    await settle();
    // Cmd K again closes it (the one chord that works over the palette).
    key('k', { metaKey: true });
    rerender(tree('t2', [], loaderOf([{ id: 'b', name: 'Priya Natarajan' }])));
    key('k', { metaKey: true });
    await settle();
    search('pri');
    expect(options()).toContain('Priya Natarajan');
    search('jon');
    expect(options()).not.toContain('Jonah Okafor');
  });

  it('leaving the frame (the idle timeout\'s sign-out goes to login without a page load) empties the list', () => {
    let seen: readonly unknown[] = ['unset'];
    function Probe() {
      seen = usePeople();
      return null;
    }
    const probe = render(<Probe />);
    const { unmount } = render(tree('t1', ['Jonah Okafor']));
    expect(seen).toHaveLength(1);
    unmount();
    probe.rerender(<Probe />);
    expect(seen).toEqual([]);
    probe.unmount();
  });

  it('a People reply that lands after the frame has gone never refills the list', async () => {
    let seen: readonly unknown[] = ['unset'];
    function Probe() {
      seen = usePeople();
      return null;
    }
    let answer: (list: { id: string; name: string }[]) => void = () => {};
    const late = vi.fn(() => new Promise<{ id: string; name: string }[]>((done) => (answer = done)));
    const probe = render(<Probe />);
    const { unmount } = render(tree('t1', [], late));
    key('k', { metaKey: true });
    expect(late).toHaveBeenCalledTimes(1);
    unmount();
    await act(async () => answer([{ id: 'a', name: 'Jonah Okafor' }]));
    probe.rerender(<Probe />);
    expect(seen).toEqual([]);
    probe.unmount();
  });

  it('another person signing in on the same team never sees the last one\'s list', () => {
    const { rerender } = render(tree('t1', ['Jonah Okafor']));
    rerender(tree('t1', [], loaderOf(null), 'u2'));
    key('k', { metaKey: true });
    search('jon');
    expect(options()).not.toContain('Jonah Okafor');
  });
});

describe('G then a letter, / and ?', () => {
  it('G then R goes to Roster for a coach, and G then O to Rounds for both roles (a coach’s is Team rounds)', () => {
    mount('coach');
    key('g');
    key('r');
    expect(push).toHaveBeenCalledWith('/golf/dashboard/roster', { scroll: false });
    push.mockClear();
    key('g');
    key('o');
    expect(push).toHaveBeenCalledWith('/golf/dashboard/rounds', { scroll: false });
    cleanup();
    push.mockClear();

    mount('player');
    key('g');
    key('o');
    expect(push).toHaveBeenCalledWith('/golf/dashboard/rounds', { scroll: false });
  });

  it('takes its letter before a page\'s own handler, which skips a key already used (Calendar binds a bare T)', () => {
    const acted: string[] = [];
    const page = vi.fn((e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      e.preventDefault();
      acted.push(e.key.toLowerCase());
    });
    window.addEventListener('keydown', page);
    mount('coach');
    key('g');
    key('t');
    window.removeEventListener('keydown', page);
    expect(push).toHaveBeenCalledWith('/golf/dashboard/team-hub', { scroll: false });
    // The page saw both keys; it acted on the G (not used by anyone) and not on the T that went to Team hub.
    expect(page).toHaveBeenCalledTimes(2);
    expect(acted).toEqual(['g']);
  });

  it('lets the sequence lapse after a second', () => {
    vi.useFakeTimers();
    const now = vi.spyOn(performance, 'now');
    mount('coach');
    now.mockReturnValue(1000);
    key('g');
    now.mockReturnValue(2001);
    key('r');
    expect(push).not.toHaveBeenCalled();
    now.mockReturnValue(3000);
    key('g');
    now.mockReturnValue(3999);
    key('r');
    expect(push).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
    now.mockRestore();
  });

  it('shows where each letter goes while G waits, and takes it away on the letter or after the second', () => {
    vi.useFakeTimers();
    mount('coach');
    key('g');
    const hint = document.querySelector('.ch-cmd-hint');
    expect(hint?.textContent).toMatch(/Go to.*R\s*Roster/);
    expect(hint?.textContent).not.toMatch(/Classes/);
    key('r');
    expect(document.querySelector('.ch-cmd-hint')).toBeNull();
    key('g');
    expect(document.querySelector('.ch-cmd-hint')).not.toBeNull();
    act(() => void vi.advanceTimersByTime(1001));
    expect(document.querySelector('.ch-cmd-hint')).toBeNull();
    vi.useRealTimers();
  });

  it('is only typing while a field has focus: no jump, no search, no sheet', () => {
    mount('coach', <input aria-label="Notes" />);
    const field = screen.getByLabelText('Notes');
    field.focus();
    key('g', {}, field);
    key('r', {}, field);
    key('?', { shiftKey: true }, field);
    expect(push).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog', { name: 'Keyboard shortcuts' })).toBeNull();
  });

  it('is suppressed while a dialog is open', () => {
    mount('coach', <dialog open aria-label="Another">content</dialog>);
    key('g');
    key('r');
    expect(push).not.toHaveBeenCalled();
  });

  it('/ focuses the page\'s search field, and is an ordinary key when there is none', () => {
    mount('coach', <input type="search" aria-label="Search players" />);
    const field = screen.getByLabelText('Search players');
    Object.defineProperty(field, 'getClientRects', { value: () => [{}] });
    key('/');
    expect(field).toHaveFocus();
    cleanup();

    mount('coach');
    const ev = new KeyboardEvent('keydown', { key: '/', cancelable: true, bubbles: true });
    act(() => void window.dispatchEvent(ev));
    expect(ev.defaultPrevented).toBe(false);
  });

  it('? opens the shortcuts, grouped, with the role\'s letters', () => {
    mount('player');
    key('?', { shiftKey: true });
    const sheet = screen.getByRole('dialog', { name: 'Keyboard shortcuts' });
    expect(within(sheet).getByText('Open the command palette')).toBeInTheDocument();
    expect(within(sheet).getByText('Rounds')).toBeInTheDocument();
    expect(within(sheet).queryByText('Recruiting')).toBeNull();
    expect(within(sheet).queryByText('New event')).toBeNull();
  });

  it('in a browser, Cmd or Ctrl and a digit are left to it (its tabs): nothing is prevented or pushed, and the sheet offers none', () => {
    mount('coach');
    let notPrevented = true;
    act(() => {
      notPrevented = fireEvent.keyDown(window, { key: '2', metaKey: true });
    });
    expect(notPrevented).toBe(true);
    act(() => {
      notPrevented = fireEvent.keyDown(window, { key: '6', ctrlKey: true });
    });
    expect(notPrevented).toBe(true);
    // Cmd N is never bound either: a browser's new window.
    act(() => {
      notPrevented = fireEvent.keyDown(window, { key: 'n', metaKey: true });
    });
    expect(notPrevented).toBe(true);
    expect(push).not.toHaveBeenCalled();
    key('?', { shiftKey: true });
    const sheet = screen.getByRole('dialog', { name: 'Keyboard shortcuts' });
    const home = within(sheet).getByText('Home', { selector: 'dt' }).closest('.ch-cmd-row') as HTMLElement;
    expect(Array.from(home.querySelectorAll('kbd')).map((k) => k.textContent)).toEqual(['G', 'H']);
  });

  it('in the app, Cmd or Ctrl and a digit goes to that sidebar section, from a field too, and not while a dialog is open', () => {
    native.on = true;
    mount('coach', <input aria-label="Notes" />);
    key('2', { metaKey: true });
    expect(push).toHaveBeenLastCalledWith('/golf/dashboard/coachhelm', { scroll: false });
    const field = screen.getByLabelText('Notes');
    field.focus();
    key('7', { ctrlKey: true }, field);
    expect(push).toHaveBeenLastCalledWith('/golf/dashboard/roster', { scroll: false });
    push.mockClear();
    key('?', { shiftKey: true });
    key('1', { metaKey: true }, screen.getByRole('dialog', { name: 'Keyboard shortcuts' }));
    expect(push).not.toHaveBeenCalled();
  });

  it('in the app, the shortcuts sheet draws each section\'s digit beside its letter, and none for the tenth', () => {
    native.on = true;
    mount('coach');
    key('?', { shiftKey: true });
    const sheet = screen.getByRole('dialog', { name: 'Keyboard shortcuts' });
    const row = (label: string) => within(sheet).getByText(label, { selector: 'dt' }).closest('.ch-cmd-row') as HTMLElement;
    const caps = (label: string) => Array.from(row(label).querySelectorAll('kbd')).map((k) => k.textContent);
    expect(caps('Home')).toEqual(['G', 'H', 'Ctrl', '1']);
    // Practice sits after Calendar, so Rounds is the ninth and Qualifiers has only its letter.
    expect(caps('Rounds').slice(-2)).toEqual(['Ctrl', '9']);
    expect(caps('Qualifiers')).toEqual(['G', 'Q']);
    expect(caps('Recruiting')).toEqual(['G', 'E']);
  });

  it('#2874 with one-key shortcuts off, G then a letter, / and ? do nothing; Cmd K, Cmd comma and Esc still work', () => {
    setOneKey(false);
    mount('coach', <input type="search" aria-label="Search players" />);
    const field = screen.getByLabelText('Search players');
    Object.defineProperty(field, 'getClientRects', { value: () => [{}] });
    key('g');
    key('r');
    expect(document.querySelector('.ch-cmd-hint')).toBeNull();
    key('?', { shiftKey: true });
    expect(screen.queryByRole('dialog', { name: 'Keyboard shortcuts' })).toBeNull();
    const slash = new KeyboardEvent('keydown', { key: '/', cancelable: true, bubbles: true });
    act(() => void window.dispatchEvent(slash));
    expect(slash.defaultPrevented).toBe(false);
    expect(field).not.toHaveFocus();
    expect(push).not.toHaveBeenCalled();
    // The modifier shortcuts are not character keys (WCAG 2.1.4 leaves them be).
    key('k', { metaKey: true });
    expect(palette()).toBeInTheDocument();
    key('k', { metaKey: true });
    expect(screen.queryByRole('dialog', { name: 'Search Clubhouse' })).toBeNull();
    key(',', { ctrlKey: true });
    expect(push).toHaveBeenCalledWith('/golf/dashboard/settings', { scroll: false });
  });

  it('#2874 the switch at the top of the shortcuts sheet turns one-key shortcuts off on this device, and back on', () => {
    mount('coach');
    key('?', { shiftKey: true });
    const sheet = screen.getByRole('dialog', { name: 'Keyboard shortcuts' });
    // jsdom is not an Apple platform, so the modifier is drawn as Ctrl (⌘ on a Mac).
    expect(sheet.textContent).toContain('Single keys work anywhere except while you are typing. Shortcuts with Ctrl always work.');
    const toggle = within(sheet).getByRole('switch', { name: 'One-key shortcuts' }) as HTMLInputElement;
    // The switch is the sheet's first control, above every list.
    expect(within(sheet).getAllByRole('switch')[0]).toBe(toggle);
    expect(toggle.checked).toBe(true);
    act(() => void fireEvent.click(toggle));
    expect(toggle.checked).toBe(false);
    expect(readOneKey()).toBe(false);
    expect(window.localStorage.getItem(CH_ONE_KEY_STORAGE_KEY)).toBe('off');
    act(() => void fireEvent.click(within(sheet).getByRole('button', { name: /close/i })));
    expect(screen.queryByRole('dialog', { name: 'Keyboard shortcuts' })).toBeNull();
    key('g');
    key('r');
    key('?', { shiftKey: true });
    expect(push).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog', { name: 'Keyboard shortcuts' })).toBeNull();
    key('k', { metaKey: true });
    expect(palette()).toBeInTheDocument();
    key('k', { metaKey: true });
    // On again (Settings, or the sheet in another tab): the next key acts.
    act(() => setOneKey(true));
    key('g');
    key('r');
    expect(push).toHaveBeenCalledWith('/golf/dashboard/roster', { scroll: false });
  });

  it('does nothing on a phone', () => {
    desktop = false;
    mount('coach');
    key('k', { metaKey: true });
    key('g');
    key('r');
    key('?', { shiftKey: true });
    expect(screen.queryByRole('dialog', { name: 'Search Clubhouse' })).toBeNull();
    expect(push).not.toHaveBeenCalled();
  });
});
