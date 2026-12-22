import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CoachUpdate, CoachUpdates } from '@/app/golf/actions/crm-coach-pages';
import type { Coach } from '../../../crm-config';

const actions = vi.hoisted(() => ({ getCoachUpdates: vi.fn(), decideCoachUpdates: vi.fn(), saveSchoolSite: vi.fn() }));
const toast = vi.hoisted(() => ({ success: vi.fn(), warning: vi.fn(), error: vi.fn() }));
vi.mock('@/app/golf/actions/crm-coach-pages', () => actions);
vi.mock('@/app/golf/actions/crm-dedup', () => ({ findDuplicateCoaches: vi.fn(async () => []), mergeCoaches: vi.fn() }));
vi.mock('@/components/ui/sonner', () => ({ toast }));

import { UpdatesView } from '../UpdatesView';

const coach = (id: string, name: string, over: Partial<Coach> = {}) => ({ id, name, school: 'Lakeside College', title: 'Head Coach', email: `${id}@example.edu`, phone: null, program: 'both', ...over }) as Coach;
const COACHES = [coach('a', 'Sam Fairway'), coach('b', 'Jo Green', { title: 'Assistant Coach' }), coach('c', 'Kit Rough', { school: 'Hillside College' })];
let next = 0;
const update = (kind: CoachUpdate['kind'], coach_id: string | null, over: Partial<CoachUpdate> = {}): CoachUpdate => ({ id: `u${(next += 1)}`, kind, coach_id, school: 'Lakeside College', old_value: null, new_value: null, person: null, page_url: 'https://golf.example.edu/staff', seen_at: '2026-12-22T12:00:00Z', ...over });
const lee = { name: 'Lee Tee', title: 'Head Women’s Golf Coach', email: 'lee@example.edu', phone: null, cell: '555-255-0120', role: 'head_coach', program: 'womens' as const, division: 'D3', conference: null, newSchool: false };

async function show(data: Partial<CoachUpdates>) {
  actions.getCoachUpdates.mockResolvedValue({ updates: [], schoolsRead: ['lakeside college'], unread: [], ...data });
  const props = { onOpenCoach: vi.fn(), onDecided: vi.fn(), onMerged: vi.fn() };
  const view = render(<UpdatesView coaches={COACHES} {...props} />);
  await waitFor(() => expect(screen.queryByLabelText('Loading the updates')).toBeNull());
  return { ...props, ...view };
}
const AWAY = { coach_id: 'z', name: 'Kit Rough', school: 'Hillside College', archived: true };
const card = (name: string | RegExp) => within(screen.getByRole('region', { name }));

beforeEach(() => {
  vi.clearAllMocks();
  actions.decideCoachUpdates.mockImplementation(async (ids: string[]) => ({ done: ids, changed: [], failed: [] }));
});

describe('UpdatesView', () => {
  it('adds every missing number at once, and none that replaces one', async () => {
    const fills = [update('phone', 'a', { new_value: '555-255-0111' }), update('phone', 'b', { new_value: '555-255-0112' })];
    const change = update('phone', 'c', { old_value: '555-255-0100', new_value: '555-255-0113', school: 'Hillside College' });
    const { onDecided } = await show({ updates: [...fills, change] });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Add all 2 phone numbers' })); });
    expect(actions.decideCoachUpdates).toHaveBeenCalledWith(fills.map((u) => u.id), true);
    expect(onDecided).toHaveBeenCalledWith(fills);
    expect(toast.success).toHaveBeenCalledWith('2 phone numbers added');
    expect(screen.queryByRole('region', { name: 'Fill in what’s missing' })).toBeNull();
    expect(card(/^Different on their page/).getByText('Now 555-255-0100')).toBeTruthy();
  });

  it('never says that somebody left, and keeps the page and the day beside it', async () => {
    const gone = update('not_listed', 'b', { new_value: null });
    const { onDecided, container } = await show({ updates: [gone, update('not_listed', 'a', { new_value: 'Head Coach, Soccer' })] });
    const group = card(/^Not with golf on their school’s page/);
    expect(group.getByText('Not on the page')).toBeTruthy();
    expect(group.getByText('On the page as Head Coach, Soccer')).toBeTruthy();
    expect(group.getAllByText(/Read Dec 22, 2026/)).toHaveLength(2);
    expect(group.getAllByRole('link', { name: 'Open the page on golf.example.edu' })[0]!.getAttribute('href')).toBe('https://golf.example.edu/staff');
    expect(container.textContent).not.toMatch(/has left|\bleft (?:the|their)|no longer (?:works|there)/i);
    await act(async () => { fireEvent.click(group.getByRole('button', { name: 'Keep: Jo Green' })); });
    expect(actions.decideCoachUpdates).toHaveBeenCalledWith([gone.id], false);
    expect(onDecided).toHaveBeenCalledWith([]);
  });

  it('shows a new coach as the page does, and who they may be', async () => {
    await show({ updates: [update('new_coach', null, { person: lee }), update('new_coach', null, { person: { ...lee, name: 'Kit Rough', email: null, cell: null, perhaps: AWAY } })] });
    const group = card(/^On the page, not in the CRM/);
    expect(group.getByText('lee@example.edu, cell 555-255-0120')).toBeTruthy();
    expect(group.getByText(/May be the same person as Kit Rough at Hillside College, archived/)).toBeTruthy();
    expect(group.getByRole('button', { name: 'Add: Kit Rough' })).toBeTruthy();
    await act(async () => { fireEvent.click(group.getByRole('button', { name: 'Add: Lee Tee' })); });
    expect(group.queryByText('Lee Tee')).toBeNull();
  });

  it('shows one team at a time, with coaches of both in each', async () => {
    const pat = { ...lee, name: 'Pat Pin', program: 'mens' as const, newSchool: true };
    await show({ updates: [update('new_coach', null, { person: lee }), update('new_coach', null, { person: pat, school: 'Away College' }), update('program', 'a', { old_value: 'both', new_value: 'womens' })] });
    expect(card(/^At schools you don’t have/).getByText('Away College, Men’s')).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: 'Women’s' }));
    expect(screen.queryByText('Pat Pin')).toBeNull();
    expect(screen.getByText('Lee Tee')).toBeTruthy();
    expect(card(/^Different on their page/).getByText('Women’s golf')).toBeTruthy();
    expect(card(/^Different on their page/).getByText('Now men’s and women’s golf')).toBeTruthy();
  });

  it('never calls a number without a label a cell, and never adds several of them at once', async () => {
    const labelled = update('cell', 'a', { new_value: '555-255-0111' });
    const bare = [update('phone', 'b', { new_value: '555-255-0112', person: { unlabelled: true } as unknown as CoachUpdate['person'] }), update('phone', 'c', { new_value: '555-255-0113', person: { unlabelled: true } as unknown as CoachUpdate['person'], school: 'Hillside College' })];
    const { container } = await show({ updates: [labelled, ...bare] });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Add the cell number' })); });
    expect(actions.decideCoachUpdates).toHaveBeenCalledWith([labelled.id], true);
    expect(screen.queryByRole('button', { name: /^Add/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Look at the numbers without a label' }));
    expect(screen.getAllByText('The page doesn’t say what kind of number it is')).toHaveLength(2);
    expect(container.textContent).not.toMatch(/probabl/i);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Use it: Jo Green' })); });
    expect(actions.decideCoachUpdates).toHaveBeenLastCalledWith([bare[0]!.id], true);
  });

  it('says who has an address already, opens them, and offers nothing but to skip it', async () => {
    const taken = [update('email', 'a', { old_value: 'a@example.edu', new_value: 'kit@example.edu', person: { heldBy: AWAY } as unknown as CoachUpdate['person'] }), update('new_coach', null, { person: { ...lee, heldBy: AWAY } })];
    const { onOpenCoach } = await show({ updates: taken });
    expect(screen.getAllByText(/Kit Rough at Hillside College, archived, has this address in the CRM/)).toHaveLength(2);
    expect(screen.queryAllByRole('button', { name: /^(?:Use it|Add)/ })).toEqual([]);
    fireEvent.click(screen.getAllByRole('button', { name: 'Open Kit Rough' })[0]!);
    expect(onOpenCoach).toHaveBeenCalledWith('z');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Skip: Lee Tee' })); });
    expect(actions.decideCoachUpdates).toHaveBeenCalledWith([taken[1]!.id], false);
  });

  it('names the holder of an address who isn’t archived without a stray comma', async () => {
    const { container } = await show({ updates: [update('new_coach', null, { person: { ...lee, heldBy: { ...AWAY, archived: false } } })] });
    expect(container.textContent).toContain('Kit Rough at Hillside College has this address in the CRM.');
  });

  it('keeps on the screen what didn’t save of many', async () => {
    const fills = [update('phone', 'a', { new_value: '555-255-0111' }), update('phone', 'b', { new_value: '555-255-0112' })];
    const { onDecided } = await show({ updates: fills });
    actions.decideCoachUpdates.mockResolvedValueOnce({ done: [fills[0]!.id], changed: [], failed: [fills[1]!.id] });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Add all 2 phone numbers' })); });
    expect(onDecided).toHaveBeenCalledWith([fills[0]]);
    expect(toast.error).toHaveBeenCalledWith('1 of 2 didn’t save', expect.any(String));
    expect(screen.getByRole('button', { name: 'Add the phone number' })).toBeTruthy();
  });

  it('adds together only the new coaches it is sure of', async () => {
    const people = [lee, { ...lee, name: 'Al Pin', email: 'al@example.edu' }, { ...lee, name: 'Bo Pin', email: null }, { ...lee, name: 'Cy Pin', email: 'cy@example.edu', program: null }, { ...lee, name: 'Kit Rough', email: 'kit@example.edu', perhaps: AWAY }, { ...lee, name: 'Di Pin', email: 'di@example.edu', heldBy: AWAY }, { ...lee, name: 'Ed Pin', email: 'ed@example.edu', phone: '555-255-0121', unlabelled: true as const }];
    const added = people.map((person) => update('new_coach', null, { person }));
    await show({ updates: added });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Add 2 with an email' })); });
    expect(actions.decideCoachUpdates).toHaveBeenCalledWith([added[0]!.id, added[1]!.id], true);
    expect(screen.getByText(/doesn’t say which team/)).toBeTruthy();
  });

  it('says so when the CRM changed meanwhile, and keeps a row that didn’t save', async () => {
    const title = update('title', 'a', { old_value: 'Assistant Coach', new_value: 'Head Coach' });
    const { onDecided } = await show({ updates: [title] });
    actions.decideCoachUpdates.mockResolvedValueOnce({ error: 'That didn’t save. Try again.' });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Use it: Sam Fairway' })); });
    expect(toast.error).toHaveBeenCalled();
    actions.decideCoachUpdates.mockResolvedValueOnce({ done: [], changed: [title.id], failed: [] });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Use it: Sam Fairway' })); });
    expect(toast.warning).toHaveBeenCalledWith('1 coach left alone', expect.stringContaining('changed since'));
    expect(onDecided).toHaveBeenCalledWith([]);
  });

  it('leaves out a coach who was archived meanwhile', async () => {
    await show({ updates: [update('phone', 'archived', { new_value: '555-255-0111' })] });
    expect(card('From school pages').getByText(/Nothing waiting/)).toBeTruthy();
  });

  it('doesn’t say that every coach matches while schools are still to be read', async () => {
    await show({ updates: [], schoolsRead: ['hillside college'], unread: [] });
    expect(screen.queryByText(/Every coach matches/)).toBeNull();
  });

  it('says why a school couldn’t be read, and takes its site where that can help', async () => {
    const at = '2026-12-22T12:00:00Z';
    await show({ unread: [{ school_key: 'lakeside college', result: 'refused', page_url: null, tried_at: at }, { school_key: 'hillside college', result: 'no_site', page_url: null, tried_at: at }] });
    const group = card(/^Schools that couldn’t be read/);
    fireEvent.click(group.getByRole('button', { name: 'Look at 2 schools' }));
    expect(group.getByText(/turned the reader away/)).toBeTruthy();
    expect(group.getAllByRole('textbox')).toHaveLength(1);
    actions.saveSchoolSite.mockResolvedValue({ site: 'goexample.com' });
    fireEvent.change(group.getByLabelText('Athletics site of Hillside College'), { target: { value: 'goexample.com' } });
    await act(async () => { fireEvent.click(group.getByRole('button', { name: 'Save' })); });
    expect(actions.saveSchoolSite).toHaveBeenCalledWith('hillside college', 'goexample.com');
    expect(group.getByText(/goexample.com is read within the hour/)).toBeTruthy();
  });

  it('offers another try when it can’t load', async () => {
    actions.getCoachUpdates.mockRejectedValueOnce(new Error('Could not load the updates'));
    render(<UpdatesView coaches={COACHES} onOpenCoach={vi.fn()} onDecided={vi.fn()} onMerged={vi.fn()} />);
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it('names each button by what it is for', async () => {
    await show({ updates: [update('phone', 'a', { new_value: '555-255-0111' }), update('email', 'b', { old_value: 'b@example.edu', new_value: 'jo@example.edu' }), update('new_coach', null, { person: lee })] });
    fireEvent.click(screen.getByRole('button', { name: 'Look at the phone numbers' }));
    const names = screen.getAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent);
    expect(new Set(names).size).toBe(names.length);
    expect(names).toEqual(expect.arrayContaining(['Use it: Sam Fairway', 'Skip: Jo Green', 'Add: Lee Tee']));
  });
});
