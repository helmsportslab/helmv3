import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
const archiveTeamDrill = vi.hoisted(() => vi.fn(async () => ({ success: true })));
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/golf/dashboard/practice/drills' }));
vi.mock('@/app/golf/actions/practice-library', () => ({ createTeamDrill: vi.fn(), archiveTeamDrill, copyLibraryDrill: vi.fn(), updateTeamDrill: vi.fn(), savePracticeGroup: vi.fn(), deletePracticeGroup: vi.fn(), savePracticeTemplate: vi.fn(), renamePracticeTemplate: vi.fn(), deletePracticeTemplate: vi.fn() }));

import { ToastProvider } from '../../../ui/Toast';
import { DrillPage, DrillsPage, TemplatesPage } from '../LibraryPages';
import { tabsFitOneRow } from '../PracticeTabs';
import { markAppRunning, RouteScope } from '../../../lib/session-state';
import type { ChDrillDetail, ChDrillRow } from '../../../data/practice-library-shape';

afterEach(() => {
  cleanup();
  router.push.mockClear();
});
const team: ChDrillRow = { id: 'd1', source: 'team', name: 'Clock drill', area: 'putting', areaLabel: 'Putting', kind: 'skill', minutes: 20, players: 'pairs', levels: 'Par 6' };
const lib: ChDrillRow = { id: 'l1', source: 'lib', name: 'Gate drill', area: 'short_game', areaLabel: 'Short game', kind: 'skill', minutes: 15, players: null, levels: null };
const detail = (r: ChDrillRow): ChDrillDetail => ({ ...r, setup: '', goal: '', equipment: [], scoring: [], tags: [], mediaUrl: null, usedIn: 4, archived: false });

/** FID-PRAC-1: the Practice tabs are real pages. */
describe('Practice library', () => {
  it('Drills filters by search and by area, and says when nothing matches', async () => {
    render(<ToastProvider><DrillsPage preview teamId="t" team={[detail(team)]} library={[detail(lib)]} /></ToastProvider>);
    const lists = () => document.querySelector('.ch-prc-drills__list') as HTMLElement;
    expect(within(lists()).getByText('Clock drill')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Short game' }));
    expect(within(lists()).queryByText('Clock drill')).toBeNull();
    expect(within(lists()).getByText('Gate drill')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'All' }));
    await userEvent.type(screen.getByRole('searchbox'), 'zzz');
    expect(screen.getByText('No drills match “zzz”')).toBeTruthy();
  });
  it('keeps the search and the area when a coach opens a drill and comes back (PRAC-C26)', async () => {
    sessionStorage.clear();
    markAppRunning();
    const page = () => render(<RouteScope value={'/practice/drills\u0000t1'}><ToastProvider><DrillsPage preview teamId="t" team={[detail(team)]} library={[detail(lib)]} /></ToastProvider></RouteScope>);
    const first = page();
    await userEvent.click(screen.getByRole('button', { name: 'Short game' }));
    await userEvent.type(screen.getByRole('searchbox'), 'gate');
    first.unmount();
    page();
    expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe('gate');
    expect(screen.getByRole('button', { name: 'Short game' }).getAttribute('aria-pressed')).toBe('true');
    sessionStorage.clear();
  });
  it('the areas are one row that shows its clipped edge, and each list is a shelf of drills', () => {
    render(<ToastProvider><DrillsPage preview teamId="t" team={[detail(team)]} library={[detail(lib)]} /></ToastProvider>);
    const areas = screen.getByRole('group', { name: 'Area' });
    expect(areas.classList.contains('ch-hscroll')).toBe(true);
    // All, and the two areas these drills are in: an area with nothing in it is not offered (PRAC-C54).
    expect([...areas.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['All', 'Putting', 'Short game']);
    expect([...document.querySelectorAll('.ch-prc-list')].every((list) => list.classList.contains('is-drills'))).toBe(true);
  });
  it('the tabs take two rows of two only when a label would not fit its column', () => {
    // A phone's row: 350 inside the well, 4 between tabs. "Templates" is about 63 wide at the default Text Size and 86 at the largest.
    expect(tabsFitOneRow(63, 350, 4, 4)).toBe(true);
    expect(tabsFitOneRow(86, 350, 4, 4)).toBe(false);
    // Not laid out yet (no width to read): stay on one row instead of guessing.
    expect(tabsFitOneRow(0, 0, 4, 4)).toBe(true);
    render(<ToastProvider><DrillsPage preview teamId="t" team={[detail(team)]} library={[detail(lib)]} /></ToastProvider>);
    expect(document.querySelector('.ch-prc-tabs')!.classList.contains('is-two')).toBe(false);
  });
  it('lists archived drills apart, marked, and shows the picked drill beside the list on a Mac', async () => {
    const gone = { ...detail({ ...team, id: 'd9', name: 'Lag ladder' }), archived: true, setup: 'Tees at 20, 30 and 40 feet.' };
    render(<ToastProvider><DrillsPage preview teamId="t" team={[detail(team), gone]} library={[detail(lib)]} /></ToastProvider>);
    const yours = screen.getByRole('region', { name: 'Your drills' });
    expect(within(yours).queryByText('Lag ladder')).toBeNull();
    const fold = document.querySelector('details.ch-prc-fold') as HTMLElement;
    expect(within(fold).getByText('Lag ladder')).toBeTruthy();
    expect(fold.querySelector('li .ch-badge')?.textContent).toBe('Archived');
    // The pane opens on the first drill, and follows a pick.
    const pane = () => document.getElementById('ch-prc-dpane') as HTMLElement;
    expect(within(pane()).getByRole('heading', { name: 'Clock drill' })).toBeTruthy();
    await userEvent.click(within(fold).getByRole('button', { name: /Lag ladder/ }));
    expect(within(pane()).getByRole('heading', { name: 'Lag ladder' })).toBeTruthy();
    expect(within(pane()).getByText('Tees at 20, 30 and 40 feet.')).toBeTruthy();
    expect(within(pane()).getByRole('button', { name: 'Restore' })).toBeTruthy();
  });
  it('an archived drill offers Restore, never Edit, and says the plans that keep it (R8)', async () => {
    render(<ToastProvider><DrillPage teamId="t" drill={{ ...detail(team), archived: true, usedIn: 2, lastUsed: 'Thu, Dec 3' }} /></ToastProvider>);
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Archive' })).toBeNull();
    expect(screen.getByText('Archived. Plans that use it keep it. Used in 2 practices, last on Thu, Dec 3')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Restore' }));
    expect(archiveTeamDrill).toHaveBeenCalledWith({ drillId: 'd1', archived: false });
    expect(router.refresh).toHaveBeenCalled();
  });
  it('a team drill edits and archives; a library drill only copies', () => {
    const { unmount } = render(<ToastProvider><DrillPage preview teamId="t" drill={detail(team)} /></ToastProvider>);
    expect(screen.getByRole('button', { name: 'Edit' })).toBeTruthy();
    expect(screen.getByText('Used in 4 practices')).toBeTruthy();
    unmount();
    render(<ToastProvider><DrillPage preview teamId="t" drill={detail(lib)} /></ToastProvider>);
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Add to your drills' })).toBeTruthy();
  });
  it('Use on a starter opens New plan with it', async () => {
    render(<ToastProvider><TemplatesPage preview teamId="t" templates={[]} /></ToastProvider>);
    await userEvent.click(screen.getByRole('button', { name: /^Three-station rotation\s*Session/ }));
    expect(router.push).toHaveBeenCalledWith('/golf/dashboard/practice?new=1&template=three-stations');
  });
  it('a template that won’t open is listed with why, and can’t start a plan (PRAC-C13)', async () => {
    render(<ToastProvider><TemplatesPage preview teamId="t" templates={[{ id: 'x', name: 'Old one', kind: 'session', minutes: 90, body: null }]} /></ToastProvider>);
    expect(screen.getByText('Old one')).toBeTruthy();
    expect(screen.getByText('This template can’t be opened, so it can’t start a plan. You can delete it.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Old one\s*Session/ })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Old one: more' }));
    expect(screen.getAllByRole('menuitem').map((m) => m.textContent)).toEqual(['Rename', 'Delete']);
  });
});
