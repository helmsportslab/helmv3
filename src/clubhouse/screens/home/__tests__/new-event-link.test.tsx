/**
 * EAR-C88: New event on Home opens Calendar's own form over Home, and the coach is still on Home once it saves. It is still a link to
 * Calendar's `?new=1`, for a new tab and for when the form's reads don't come. (MAC-03 did this before the Tile board dropped it.)
 * An empty card's Invite players goes to Roster's invite sheet.
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RouterContext } from 'next/dist/shared/lib/router-context.shared-runtime';
import type { ContextType } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const router = { push: vi.fn(), refresh: vi.fn() };
const inputs = vi.fn();
const editor = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/golf/dashboard', useSearchParams: () => new URLSearchParams() }));
vi.mock('next/dynamic', () => ({ default: () => (props: Record<string, unknown>) => editor(props) }));
vi.mock('../../../data/event-editor-inputs', () => ({ getEventEditorInputs: () => inputs() }));
vi.mock('../HomeEventEditor', () => ({ HomeEventEditor: () => null }));
vi.mock('../../../lib/track', () => ({ chTrail: vi.fn(), chReport: vi.fn() }));

import { InvitePlayersButton } from '../HomeBoard';
import { HomeActions } from '../HomeActions';
import { NewEventHost } from '../NewEventHost';

const INPUTS = { events: [], people: [], peopleError: false, timezone: 'America/New_York', today: '2026-11-16', nowHour: 9, tournamentsEnabled: false, teamId: 't1' };
const HREF = '/golf/dashboard/calendar?new=1';
/** What next/link itself pushes to when nobody stops it: a plain link leaving Home. Without a router it ignores a press. */
const left = vi.fn();
const linkRouter = { push: left, replace: left, prefetch: async () => {} } as unknown as ContextType<typeof RouterContext>;
const home = (children = <HomeActions teamChatId={null} phone />) => (
  <RouterContext.Provider value={linkRouter}>
    <NewEventHost>
      <h1>Good morning</h1>
      {children}
    </NewEventHost>
  </RouterContext.Provider>
);
const last = () => editor.mock.calls.at(-1)![0] as { seed: unknown; inputs: unknown; onClose: () => void; onSaved: () => void };
/** The dialog, once the form's code and its reads are in. */
const form = () => screen.findByRole('dialog', { name: 'New event' }, { timeout: 15000 });

beforeEach(() => {
  vi.clearAllMocks();
  inputs.mockResolvedValue(INPUTS);
  editor.mockReturnValue(<div role="dialog" aria-label="New event" />);
});
afterEach(cleanup);

describe('Home: New event opens its form over Home (EAR-C88)', () => {
  it.each([
    ['the row on the phone', <HomeActions key="row" teamChatId={null} phone />],
    ['the head on a computer', <HomeActions key="head" teamChatId={null} />],
  ])('from %s: the form shows with Home still behind it', async (_, from) => {
    render(home(from));
    await userEvent.click(screen.getByRole('link', { name: 'New event' }));
    await form();
    expect(screen.getByRole('heading', { name: 'Good morning' })).toBeTruthy();
    expect(left).not.toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();
    expect(last()).toMatchObject({ seed: { event: null }, inputs: INPUTS });
  });

  it('two quick presses open one form, from one read', async () => {
    render(home());
    const a = screen.getByRole('link', { name: 'New event' });
    fireEvent.click(a);
    fireEvent.click(a);
    await form();
    expect(inputs).toHaveBeenCalledTimes(1);
  });

  it('keeps one seed for the whole opening, so a refresh of Home behind it never resets what the coach typed', async () => {
    const view = render(home());
    await userEvent.click(screen.getByRole('link', { name: 'New event' }));
    await form();
    const { seed } = last();
    view.rerender(home(<p>The rest of the board</p>));
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(last().seed).toBe(seed);
  });

  it('a saved event closes the form and refreshes Home; the next press reads the week again', async () => {
    render(home());
    await userEvent.click(screen.getByRole('link', { name: 'New event' }));
    await form();
    last().onSaved();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(router.refresh).toHaveBeenCalledTimes(1);
    expect(router.push).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('link', { name: 'New event' }));
    await waitFor(() => expect(inputs).toHaveBeenCalledTimes(2));
  });

  it.each([
    ['come back empty', () => inputs.mockResolvedValue(null)],
    ['throw', () => inputs.mockRejectedValue(new Error('offline'))],
  ])('goes to Calendar’s form when the reads %s', async (_, fail) => {
    fail();
    render(home());
    await userEvent.click(screen.getByRole('link', { name: 'New event' }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith(HREF));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('is a plain link to Calendar’s form for a new tab, and wherever Home isn’t around it', () => {
    render(home());
    const a = screen.getByRole('link', { name: 'New event' });
    expect(a.getAttribute('href')).toBe(HREF);
    fireEvent.click(a, { metaKey: true });
    expect(inputs).not.toHaveBeenCalled();
    cleanup();
    render(<HomeActions teamChatId={null} phone />);
    expect(screen.getByRole('link', { name: 'New event' }).getAttribute('href')).toBe(HREF);
  });

  it('Invite players opens Roster’s invite sheet', () => {
    render(<InvitePlayersButton />);
    expect(screen.getByRole('link', { name: 'Invite players' }).getAttribute('href')).toBe('/golf/dashboard/roster?invite=1');
  });
});
