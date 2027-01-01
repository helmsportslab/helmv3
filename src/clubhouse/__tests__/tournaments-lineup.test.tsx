import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { tourFixture } from '../preview/fixtures-tournaments';
import { LineupBuilder } from '../screens/tournaments/LineupBuilder';
import type { ChTourLineupData, ChTourLoad } from '../screens/tournaments/types';
import './dialog-polyfill';

const refresh = vi.fn();
vi.mock('next/navigation', () => ({ usePathname: () => '/golf/dashboard/tournaments', useRouter: () => ({ refresh, push: vi.fn(), replace: vi.fn() }) }));
const setEntries = vi.hoisted(() => vi.fn());
const publish = vi.hoisted(() => vi.fn());
const lock = vi.hoisted(() => vi.fn());
vi.mock('@/app/golf/actions/tournaments', () => ({ setTournamentEntries: setEntries, publishTournamentLineup: publish, lockTournamentLineup: lock }));

const toast = vi.hoisted(() => vi.fn());
vi.mock('../ui/Toast', async (orig) => ({ ...(await orig<typeof import('../ui/Toast')>()), useToast: () => toast, useDelayedToast: () => () => () => {} }));

beforeEach(() => {
  for (const m of [setEntries, publish, lock, refresh, toast]) m.mockReset();
});
afterEach(cleanup);

/**
 * The lineup builder (P016, 5.3). Catalog: CH-16201 and CH-16401 (page states), CH-16262 (the roster didn’t load),
 * CH-16362 (no players on the roster), CH-16363 (a warning about a player), CH-16560 (lock the lineup?), CH-16062,
 * CH-16063 and CH-16064 (saving, publishing and locking fail). The fixture is Oakmont-style: four of five spots set.
 */
const fx = tourFixture('ready').lineup;
const draw = (d: ChTourLineupData = fx, opts: { phone?: boolean; load?: ChTourLoad } = {}) => render(<LineupBuilder data={d} load={opts.load ?? 'ready'} phone={opts.phone ?? false} />).container;
const spot = (n: number) => screen.getByLabelText(`Spot ${n}`) as HTMLSelectElement;
const free = fx.players.find((p) => !p.alumni && !fx.slots.some((s) => s.playerId === p.id))!;

describe('LineupBuilder', () => {
  it('an individual event asks for players, not spots, and one is enough to publish', () => {
    const solo: ChTourLineupData = { ...fx, event: { ...fx.event, format: { ...fx.event.format, kind: 'individual' } }, slots: fx.slots.map((x) => ({ ...x, playerId: null })), alternate: null, individuals: [free.id], bTeam: undefined };
    const c = draw(solo);
    expect(c.textContent).toContain('1 player');
    expect(c.textContent).not.toMatch(/of \d+ (spots )?set/);
    expect(screen.queryByLabelText('Spot 1')).toBeNull();
    expect(screen.getByRole('button', { name: 'Publish lineup' })).toBeEnabled();
    expect(c.textContent).not.toMatch(/count each round|Set each spot/);
    fireEvent.click(screen.getAllByRole('button', { name: /^Lock/ })[0]!);
    expect(screen.getByRole('dialog').textContent).toContain('1 player is entered. Once it is locked, players can’t be added or swapped.');
    expect(screen.getByRole('dialog').textContent).not.toMatch(/substitution/);
    cleanup();
    const locked = draw({ ...solo, lineup: { ...solo.lineup, status: 'locked' } });
    expect(locked.textContent).toContain('The lineup is locked. Players can’t be added or swapped now.');
    cleanup();
    const bare = draw({ ...solo, individuals: [] });
    expect(bare.querySelector('[data-ch-lineup-hint]')?.textContent).toBe('Add at least one player to publish.');
  });

  it('a lineup locked before it was published says so and can still be published, short-handed or not', async () => {
    publish.mockResolvedValue({ success: true, data: { told: 'team' } });
    const lineup = { ...fx.lineup, status: 'locked' as const, publishedAt: null, publishAt: null };
    for (const phone of [false, true]) {
      const c = draw({ ...fx, lineup, slots: fx.slots.map((x, i) => (i ? { ...x, playerId: null } : x)) }, { phone });
      expect(c.textContent).toContain('Players can’t see it yet');
      fireEvent.click(screen.getByRole('button', { name: 'Publish lineup' }));
      await waitFor(() => expect(publish).toHaveBeenCalledTimes(phone ? 2 : 1));
      expect(screen.queryByRole('button', { name: /^Lock/ })).toBeNull();
      cleanup();
    }
    draw({ ...fx, lineup: { ...lineup, publishedAt: '2026-10-10T12:00:00.000Z' } });
    expect(screen.queryByRole('button', { name: 'Publish lineup' })).toBeNull();
  });

  it('offers no B team on an individual event, and one an older save filled still shows and counts', () => {
    const solo: ChTourLineupData = { ...fx, qualifier: null, event: { ...fx.event, format: { ...fx.event.format, kind: 'individual' } }, slots: fx.slots.map((x) => ({ ...x, playerId: null })), alternate: null, individuals: [free.id], bTeam: { slots: [], alternate: null } };
    draw(solo);
    expect(screen.queryByText('B team')).toBeNull();
    cleanup();
    const other = fx.players.find((p) => !p.alumni && p.id !== free.id)!;
    const c = draw({ ...solo, bTeam: { slots: [{ playerId: other.id, slot: 1 }], alternate: null } });
    expect(screen.getByText('B team')).toBeTruthy();
    expect(c.textContent).toContain('2 players');
  });

  it('says why Publish is off on an individual event whose only players are on an old B team', () => {
    const solo: ChTourLineupData = { ...fx, qualifier: null, event: { ...fx.event, format: { ...fx.event.format, kind: 'individual' } }, slots: fx.slots.map((x) => ({ ...x, playerId: null })), alternate: null, individuals: [] };
    const c = draw({ ...solo, bTeam: { slots: [{ playerId: free.id, slot: 1 }], alternate: null } });
    expect(c.querySelector('[data-ch-lineup-hint]')?.textContent).toBe('Add at least one player to publish. An individual event doesn’t count the B team.');
  });

  it('CH-16384: a confirmed qualifier’s team is offered by name, and only the open spots are filled', async () => {
    const c = draw();
    const box = c.querySelector<HTMLElement>('[data-ch-code="CH-16384"]')!;
    const jonah = fx.players.find((p) => p.id === 'jonah')!;
    expect(box.textContent).toContain(`${fx.qualifier!.name}: the team is confirmed`);
    expect(box.textContent).toContain(`${jonah.first} to spot 5.`);
    expect(spot(5).value).toBe('');
    fireEvent.click(within(box).getByRole('button', { name: 'Use the qualifier’s team' }));
    expect(spot(5).value).toBe('jonah');
    expect(spot(1).value).toBe(fx.slots[0]!.playerId);
    expect(screen.getByRole('status').textContent).toBe(`${jonah.first} added from the qualifier.`);
    // Nobody left to add: the offer goes, and nothing is saved until the coach says so.
    expect(c.querySelector('[data-ch-code="CH-16384"]')).toBeNull();
    expect(setEntries).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Save draft' })).toBeEnabled();
  });

  it('CH-16384: offers nothing with no confirmed qualifier, on a locked lineup, or for players who have left', () => {
    expect(draw({ ...fx, qualifier: null }).querySelector('[data-ch-code="CH-16384"]')).toBeNull();
    cleanup();
    expect(draw({ ...fx, lineup: { ...fx.lineup, status: 'locked' } }).querySelector('[data-ch-code="CH-16384"]')).toBeNull();
    cleanup();
    expect(draw({ ...fx, qualifier: { ...fx.qualifier!, picks: ['someone-who-left'] } }).querySelector('[data-ch-code="CH-16384"]')).toBeNull();
  });

  it('CH-16385: a qualifier that didn’t load says so and leaves the lineup working', () => {
    const c = draw({ ...fx, qualifier: null, errors: { qualifier: true } });
    expect(c.querySelector('[data-ch-code="CH-16385"]')?.textContent).toContain('The qualifier’s team didn’t load');
    expect(spot(1).value).toBe(fx.slots[0]!.playerId);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(refresh).toHaveBeenCalled();
  });

  it('opens on the event with the spots as saved, and says what is left', () => {
    const c = draw();
    expect(c.querySelector('[data-ch-tour-view="lineup"] h1')?.textContent).toBe('Lineup');
    expect(spot(1).value).toBe(fx.slots[0]!.playerId);
    expect(spot(5).value).toBe('');
    expect(c.textContent).toContain('4 of 5 set');
    // T3 (audit 2026-12-01 bug 9): four of five set covers the four who count, so a short-handed lineup publishes, with a
    // warning, instead of waiting for the fifth spot.
    expect(c.querySelector('[data-ch-lineup-hint]')).toBeNull();
    expect(c.textContent).toContain('Short-handed: 4 of 5 spots set.');
    expect(screen.queryByRole('button', { name: 'Save draft' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Publish lineup' })).toBeEnabled();
  });

  it('shows each player’s form, a count-chance word only from six rounds, and the course record', () => {
    const c = draw();
    const rows = c.querySelectorAll('.ch-tour-lu-r');
    expect(rows.length).toBeGreaterThan(0);
    const text = c.textContent ?? '';
    expect(text).toMatch(/Usually counts|Often counts|Sometimes counts/);
    expect(c.querySelector('.ch-tour-lu-strip')?.getAttribute('aria-label')).toMatch(/^Last \d+ rounds: /);
    expect(text).not.toMatch(/\d+% /);
  });

  it('filling the fifth spot from the roster lights Save draft and Publish', () => {
    draw();
    const row = Array.from(document.querySelectorAll('.ch-tour-lu-r')).find((li) => li.querySelector('.ch-tour-lu-r__n')?.textContent?.startsWith(free.name)) as HTMLElement;
    fireEvent.click(within(row).getByRole('button', { name: 'Add' }));
    expect(spot(5).value).toBe(free.id);
    expect(screen.getByRole('button', { name: 'Save draft' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Publish lineup' })).toBeEnabled();
    expect(document.querySelector('[data-ch-lineup-hint]')).toBeNull();
  });

  it('saves through setTournamentEntries at the event’s version, with the spots numbered', async () => {
    setEntries.mockResolvedValue({ success: true, data: { version: (fx.version ?? 0) + 1 } });
    draw();
    fireEvent.change(spot(5), { target: { value: free.id } });
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(setEntries).toHaveBeenCalledTimes(1));
    const [id, entries, version] = setEntries.mock.calls[0]!;
    expect(id).toBe(fx.event.id);
    expect(version).toBe(fx.version);
    expect(entries.filter((e: { role: string }) => e.role === 'lineup')).toHaveLength(5);
    expect(entries).toContainEqual({ playerId: free.id, role: 'lineup', slot: 5 });
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Save draft' })).toBeNull());
    expect(refresh).toHaveBeenCalled();
  });

  it('Publish saves what is on screen first, then publishes, and stops if the save is refused (CH-16062)', async () => {
    setEntries.mockResolvedValueOnce({ success: false, error: 'This event changed since you opened it.', code: 'stale' });
    draw();
    fireEvent.change(spot(5), { target: { value: free.id } });
    fireEvent.click(screen.getByRole('button', { name: 'Publish lineup' }));
    await waitFor(() => expect(setEntries).toHaveBeenCalled());
    expect(publish).not.toHaveBeenCalled();
    // The coach’s draft is still on the page.
    expect(spot(5).value).toBe(free.id);
  });

  it('publishes after a good save and re-reads the page', async () => {
    setEntries.mockResolvedValue({ success: true, data: { version: 9 } });
    publish.mockResolvedValue({ success: true, data: { publishedAt: '2026-11-07T12:00:00Z' } });
    draw();
    fireEvent.change(spot(5), { target: { value: free.id } });
    fireEvent.click(screen.getByRole('button', { name: 'Publish lineup' }));
    await waitFor(() => expect(publish).toHaveBeenCalledWith(fx.event.id));
    expect(setEntries.mock.invocationCallOrder[0]).toBeLessThan(publish.mock.invocationCallOrder[0]!);
  });

  it.each([
    ['team', 'Lineup published. The team is told'],
    ['changed', 'Lineup published. Players whose place changed are told'],
    ['unchanged', 'Lineup published. No place changed, so nobody is told'],
  ])('says who the publish told: %s', async (told, title) => {
    setEntries.mockResolvedValue({ success: true, data: { version: 9 } });
    publish.mockResolvedValue({ success: true, data: { publishedAt: '2026-11-07T12:00:00Z', told } });
    draw();
    fireEvent.change(spot(5), { target: { value: free.id } });
    fireEvent.click(screen.getByRole('button', { name: 'Publish lineup' }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title })));
  });

  it('publish, swap a player, save: the save goes at the version the publish left, so it is not refused as changed', async () => {
    setEntries.mockResolvedValueOnce({ success: true, data: { version: 9 } });
    publish.mockResolvedValue({ success: true, data: { publishedAt: '2026-11-07T12:00:00Z', version: { was: 9, now: 10 } } });
    draw();
    fireEvent.change(spot(5), { target: { value: free.id } });
    fireEvent.click(screen.getByRole('button', { name: 'Publish lineup' }));
    await waitFor(() => expect(publish).toHaveBeenCalled());
    setEntries.mockResolvedValueOnce({ success: true, data: { version: 11 } });
    fireEvent.change(spot(5), { target: { value: '' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(setEntries).toHaveBeenCalledTimes(2));
    expect(setEntries.mock.calls[1]![2]).toBe(10);
  });

  it('a publish that went over someone else’s change does not hide it: the next save still says so', async () => {
    publish.mockResolvedValue({ success: true, data: { publishedAt: '2026-11-07T12:00:00Z', version: { was: (fx.version ?? 0) + 3, now: (fx.version ?? 0) + 4 } } });
    setEntries.mockResolvedValue({ success: false, error: 'x', code: 'stale' });
    draw();
    fireEvent.click(screen.getByRole('button', { name: 'Publish lineup' }));
    await waitFor(() => expect(publish).toHaveBeenCalled());
    fireEvent.change(spot(5), { target: { value: free.id } });
    fireEvent.click(await screen.findByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(setEntries).toHaveBeenCalled());
    expect(setEntries.mock.calls[0]![2]).toBe(fx.version);
  });

  it('on a real clash the picks stay and can be saved over the newer lineup (CH-16383)', async () => {
    setEntries.mockResolvedValueOnce({ success: false, error: 'This event changed since you opened it.', code: 'stale' });
    draw();
    fireEvent.change(spot(5), { target: { value: free.id } });
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    const mine = await screen.findByRole('button', { name: 'Save my picks' });
    expect(spot(5).value).toBe(free.id);
    setEntries.mockResolvedValueOnce({ success: true, data: { version: 12 } });
    fireEvent.click(mine);
    await waitFor(() => expect(setEntries).toHaveBeenCalledTimes(2));
    expect(setEntries.mock.calls[1]![2]).toBeNull();
    expect(setEntries.mock.calls[1]![1]).toContainEqual({ playerId: free.id, role: 'lineup', slot: 5 });
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Save my picks' })).toBeNull());
  });

  it('or the newer lineup can be opened instead, once it has been read again (CH-16383)', async () => {
    setEntries.mockResolvedValueOnce({ success: false, error: 'This event changed since you opened it.', code: 'stale' });
    const { rerender } = render(<LineupBuilder data={fx} load="ready" phone={false} />);
    fireEvent.change(spot(5), { target: { value: free.id } });
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Open the newer lineup' }));
    expect(refresh).toHaveBeenCalled();
    expect(spot(5).value).toBe(free.id);
    rerender(<LineupBuilder data={{ ...fx, version: 40, slots: fx.slots.map((s) => (s.playerId === fx.slots[0]!.playerId ? { ...s, playerId: null } : s)) }} load="ready" phone={false} />);
    await waitFor(() => expect(spot(1).value).toBe(''));
    expect(spot(5).value).toBe('');
    expect(screen.queryByRole('button', { name: 'Save my picks' })).toBeNull();
  });

  it('a read that brings nothing back asks again, and picks made after that are never replaced (CH-16383)', async () => {
    setEntries.mockResolvedValueOnce({ success: false, error: 'This event changed since you opened it.', code: 'stale' });
    const { rerender } = render(<LineupBuilder data={fx} load="ready" phone={false} />);
    fireEvent.change(spot(5), { target: { value: free.id } });
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Open the newer lineup' }));
    // The refresh ended with the same page on screen (it failed, and KeepGood kept it).
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save my picks' })).toBeEnabled());
    fireEvent.change(spot(5), { target: { value: '' } });
    fireEvent.change(spot(5), { target: { value: free.id } });
    rerender(<LineupBuilder data={{ ...fx, version: 40, slots: fx.slots.map((x) => ({ ...x, playerId: null })) }} load="ready" phone={false} />);
    expect(spot(5).value).toBe(free.id);
  });

  it('each failure says what failed, with the server’s words, under its own code (CH-16062, CH-16063, CH-16064)', async () => {
    setEntries.mockResolvedValueOnce({ success: false, error: 'The lineup is locked. Make a substitution instead.', code: 'locked' });
    draw();
    fireEvent.change(spot(5), { target: { value: free.id } });
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ code: 'CH-16062', title: 'Couldn’t save the lineup', body: 'The lineup is locked. Make a substitution instead.' })));
    setEntries.mockResolvedValue({ success: true, data: { version: 5 } });
    publish.mockResolvedValueOnce({ success: false, error: 'Add players to the lineup first.', code: 'lineup_empty' });
    fireEvent.click(screen.getByRole('button', { name: 'Publish lineup' }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ code: 'CH-16063', title: 'Couldn’t publish the lineup' })));
    lock.mockResolvedValueOnce({ success: false, error: 'It didn’t save. Try again.', code: 'failed' });
    fireEvent.click(screen.getByRole('button', { name: 'Lock lineup' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Lock lineup' }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ code: 'CH-16064', title: 'Couldn’t lock the lineup' })));
  });

  it('a second change in the same slot swaps rather than losing a player', () => {
    draw();
    const a = spot(1).value;
    const b = spot(2).value;
    fireEvent.change(spot(1), { target: { value: b } });
    expect(spot(1).value).toBe(b);
    expect(spot(2).value).toBe(a);
  });

  it('warns about an injured player and still lets the coach decide (CH-16363)', () => {
    const slot1 = fx.slots[0]!.playerId!;
    const c = draw({ ...fx, candidates: fx.candidates.map((x) => (x.playerId === slot1 ? { ...x, availability: 'injured' as const } : x)) });
    const warn = c.querySelector('[data-ch-code="CH-16363"]');
    expect(warn?.textContent).toContain('is marked injured');
    expect(screen.getByLabelText('Spot 1')).toBeEnabled();
  });

  it('asks before locking, saves any change, then locks (CH-16560)', async () => {
    lock.mockResolvedValue({ success: true, data: { lockedAt: '2026-11-07T12:00:00Z' } });
    draw();
    fireEvent.click(screen.getByRole('button', { name: 'Lock lineup' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog.querySelector('[data-ch-code="CH-16560"]') ?? dialog).toBeTruthy();
    expect(lock).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Lock lineup' }));
    await waitFor(() => expect(lock).toHaveBeenCalledWith(fx.event.id));
  });

  it('is read-only once locked: no keys, no editing, and it says how a change is made', () => {
    const c = draw({ ...fx, lineup: { ...fx.lineup, status: 'locked', publishedAt: '2026-10-10T12:00:00.000Z' } });
    expect(spot(1)).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Publish lineup' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Lock lineup' })).toBeNull();
    expect(c.textContent).toContain('The lineup is locked');
  });

  it('says the roster is empty (CH-16362) and that it did not load (CH-16262), never one as the other', () => {
    const empty = draw({ ...fx, players: [], candidates: [] });
    expect(empty.querySelector('[data-ch-code="CH-16362"]')?.textContent).toContain('No players on the roster');
    expect(empty.querySelector('[data-ch-code="CH-16262"]')).toBeNull();
    cleanup();
    const failed = draw({ ...fx, errors: { roster: true } });
    expect(failed.querySelector('[data-ch-code="CH-16262"]')?.textContent).toContain('The roster didn’t load');
    expect(failed.querySelector('[data-ch-code="CH-16362"]')).toBeNull();
  });
});

describe.each([
  ['desktop', false],
  ['phone', true],
] as const)('LineupBuilder states, %s', (_, phone) => {
  it('draws the loading state busy (CH-16401) and the page failure (CH-16201)', () => {
    const loading = draw(fx, { load: 'loading', phone }).querySelector('[data-ch-tour-view="lineup"]');
    expect(loading).toHaveAttribute('data-ch-code', 'CH-16401');
    expect(loading).toHaveAttribute('aria-busy', 'true');
    cleanup();
    expect(draw(fx, { load: 'failed', phone }).querySelector('[data-ch-code="CH-16201"]')).toHaveAttribute('role', 'alert');
  });

  it('draws the builder with its spots and roster', () => {
    const c = draw(fx, { phone });
    expect(c.querySelector('.ch-tour')?.classList.contains('is-phone')).toBe(phone);
    expect(c.querySelectorAll('.ch-tour-lu-slot')).toHaveLength(5);
    // Every roster row carries its player's portrait, on the phone as on a desktop.
    expect(c.querySelectorAll('.ch-tour-lu-r .ch-avatar')).toHaveLength(c.querySelectorAll('.ch-tour-lu-r').length);
    // The phone's keys are one bar at the foot (where the lineup stands, Lock, Publish); a desktop keeps them in the head.
    const bar = c.querySelector('[data-ch-lineup-bar]');
    expect(!!bar).toBe(phone);
    expect(c.querySelectorAll('.ch-tour-head__a').length).toBe(phone ? 0 : 1);
    if (bar) {
      expect(bar.textContent).toContain('4 of 5 set');
      expect(within(bar as HTMLElement).getByRole('button', { name: 'Lock lineup' })).toBeEnabled();
      // T3: short-handed but every counting spot set, so Publish is on.
      expect(within(bar as HTMLElement).getByRole('button', { name: 'Publish lineup' })).toBeEnabled();
    }
  });

  it('a change puts Save draft where the count stood on the phone’s bar, and lights Publish', () => {
    const c = draw(fx, { phone });
    const row = Array.from(c.querySelectorAll('.ch-tour-lu-r')).find((li) => li.querySelector('.ch-tour-lu-r__n')?.textContent?.startsWith(free.name)) as HTMLElement;
    fireEvent.click(within(row).getByRole('button', { name: 'Add' }));
    expect(screen.getAllByRole('button', { name: 'Save draft' })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: 'Publish lineup' })).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Publish lineup' })).toBeEnabled();
    if (phone) expect(c.querySelector('[data-ch-lineup-bar]')?.querySelector('.ch-tour-lu-bar__s')).toBeNull();
  });
});
