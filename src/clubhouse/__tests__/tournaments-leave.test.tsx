import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import './dialog-polyfill';

const nav = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ usePathname: () => '/golf/dashboard/tournaments', useRouter: () => nav }));
const write = vi.hoisted(() => ({ entries: vi.fn(), update: vi.fn(), create: vi.fn(), reflect: vi.fn(), results: vi.fn(), field: vi.fn() }));
vi.mock('@/app/golf/actions/tournaments', () => ({ setTournamentEntries: write.entries, publishTournamentLineup: vi.fn(), lockTournamentLineup: vi.fn(), updateTournament: write.update, saveTournamentField: write.field, substituteTournamentPlayer: vi.fn(), markTournament: vi.fn() }));
vi.mock('@/app/golf/actions/tournaments-player', () => ({ saveTournamentReflection: write.reflect }));
vi.mock('@/app/golf/actions/tournaments-holes', () => ({ saveTournamentHole: vi.fn() }));
vi.mock('@/app/golf/actions/tournaments-calendar', () => ({ createTournamentFromCalendar: write.create }));
vi.mock('@/app/golf/actions/tournaments-import', () => ({ importTournamentResults: write.results }));
vi.mock('@/app/golf/actions/travel', () => ({ updateGolfTravelItinerary: vi.fn() }));
vi.mock('../screens/qualifiers/writes', () => ({ LIVE_WRITES: { courses: vi.fn(async () => []), tees: vi.fn(async () => []) } }));
vi.mock('../ui/Toast', async (orig) => ({ ...(await orig<typeof import('../ui/Toast')>()), useToast: () => vi.fn(), useDelayedToast: () => () => () => {} }));

import { tourFixture } from '../preview/fixtures-tournaments';
import { EventForm } from '../screens/tournaments/EventForm';
import { ImportResults } from '../screens/tournaments/ImportResults';
import { LineupBuilder } from '../screens/tournaments/LineupBuilder';
import { PlayerEvent } from '../screens/tournaments/PlayerEvent';
import { FieldSheet } from '../screens/tournaments/round-actions';
import { chTrailLeft, chTrailShown } from '../lib/back-to';
import { chNavHeld, chNavOnceReset } from '../lib/nav-once';
import { PhoneChromeProvider, usePhoneChromeState } from '../shell/phone-chrome';
import { chAskToLeave } from '../lib/leave-guard';

/**
 * Leaving a form with something unsaved asks first (I-1), by Cancel, the bar's or browser's Back, Escape, a swipe and a
 * link alike; with nothing unsaved, or once it is saved, nothing is asked. The question is the shared one (CH-8509).
 */
const fx = tourFixture('ready');
const free = fx.lineup.players.find((p) => !p.alumni && !fx.lineup.slots.some((s) => s.playerId === p.id))!;
const oakmont = fx.player.events.e33!;
const unwritten = { ...oakmont, event: { ...oakmont.event!, reflection: { state: 'unwritten' as const, body: '', updatedAt: null } } };

const FORMS: Array<{ name: string; view: (phone: boolean) => ReactElement; edit: () => void; still: () => void; parent: string }> = [
  {
    name: 'the lineup',
    view: (phone) => <LineupBuilder data={fx.lineup} load="ready" phone={phone} />,
    edit: () => fireEvent.change(screen.getByLabelText('Spot 5'), { target: { value: free.id } }),
    still: () => expect((screen.getByLabelText('Spot 5') as HTMLSelectElement).value).toBe(free.id),
    parent: `/golf/dashboard/tournaments/${fx.lineup.event.id}`,
  },
  {
    name: 'the event form',
    view: (phone) => <EventForm data={fx.form.create} phone={phone} />,
    edit: () => fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Test Invitational' } }),
    still: () => expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Test Invitational'),
    parent: '/golf/dashboard/tournaments',
  },
  {
    name: 'the reflection',
    view: (phone) => <PlayerEvent data={unwritten} load="ready" phone={phone} />,
    edit: () => fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Kept it in play.' } }),
    still: () => expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe('Kept it in play.'),
    parent: '/golf/dashboard/tournaments',
  },
];

/** Where the shell puts the page's top bar. */
function BarSlot() {
  return <div ref={usePhoneChromeState().setSlot} />;
}

const question = () => document.querySelector('dialog[open][data-ch-code="CH-8509"]');
const answer = (name: string) => fireEvent.click(within(question() as HTMLElement).getByRole('button', { name }));
/** A link elsewhere on the page (the desk rail): Next's Link is a plain anchor whose click navigates unless prevented. */
function railLink(): HTMLAnchorElement {
  const a = document.createElement('a');
  a.href = '/golf/dashboard/roster';
  a.textContent = 'Roster';
  document.body.append(a);
  return a;
}
const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 30))));
/** The browser's Back, and the iPhone's edge swipe, which is the same step. */
const browserBack = async () => {
  await settle();
  window.history.back();
  await settle();
};
const unload = () => {
  const e = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(e);
  return e.defaultPrevented;
};

beforeEach(() => {
  for (const m of [...Object.values(nav), ...Object.values(write)]) m.mockReset();
  window.history.replaceState(null, '', '/golf/dashboard/tournaments/here');
});
afterEach(async () => {
  cleanup();
  document.body.replaceChildren();
  // Nothing opens here for real, so the hold is let go by hand, and the steps the form held come off before the next test.
  chNavOnceReset();
  chTrailLeft();
  await act(async () => void (await new Promise((r) => setTimeout(r, 150))));
});

describe.each(FORMS)('leaving $name', ({ view, edit, still, parent }) => {
  it('by a link asks while something is unsaved; Keep editing keeps it and Discard goes where the link went', async () => {
    render(view(false));
    edit();
    const a = railLink();
    expect(fireEvent.click(a)).toBe(false);
    expect(question()).toBeInTheDocument();
    expect(nav.push).not.toHaveBeenCalled();
    answer('Keep editing');
    await waitFor(() => expect(question()).toBeNull());
    still();
    fireEvent.click(a);
    answer('Discard');
    expect(nav.push.mock.calls).toEqual([['/golf/dashboard/roster']]);
  });

  it('by the browser’s Back or a swipe asks, and Discard goes back', async () => {
    render(view(false));
    edit();
    await browserBack();
    expect(question()).toBeInTheDocument();
    expect(nav.replace).not.toHaveBeenCalled();
    answer('Discard');
    expect(nav.replace.mock.calls).toEqual([[parent]]);
  });

  it('by the browser’s Back on an older iPhone: Discard steps over the form’s own steps, to the page before', async () => {
    window.history.replaceState(null, '', '/golf/dashboard/roster');
    chTrailShown('/golf/dashboard/roster', false);
    window.history.pushState(null, '', '/golf/dashboard/tournaments/here');
    chTrailShown('/golf/dashboard/tournaments/here', false);
    render(view(false));
    edit();
    await browserBack();
    expect(question()).toBeInTheDocument();
    await settle();
    answer('Discard');
    await waitFor(() => expect(window.location.pathname).toBe('/golf/dashboard/roster'));
    expect(nav.replace).not.toHaveBeenCalled();
  });

  it('by the bar’s Back key: Discard opens the page and holds the history still until it is there', async () => {
    render(
      <PhoneChromeProvider>
        <BarSlot />
        {view(true)}
      </PhoneChromeProvider>,
    );
    edit();
    fireEvent.click(document.querySelector('.ch-pbar__back')!);
    expect(question()).toBeInTheDocument();
    expect(nav.push).not.toHaveBeenCalled();
    answer('Discard');
    expect(nav.push).toHaveBeenCalledTimes(1);
    expect(chNavHeld()).toBe(true);
  });

  it('by the bar’s Back on a phone asks; clean, it just goes', async () => {
    render(view(true));
    const go = vi.fn();
    chAskToLeave(go);
    expect(go).toHaveBeenCalledTimes(1);
    edit();
    act(() => chAskToLeave(go));
    expect(question()).toBeInTheDocument();
    expect(go).toHaveBeenCalledTimes(1);
    answer('Discard');
    expect(go).toHaveBeenCalledTimes(2);
  });

  it('by closing the tab is held while something is unsaved', () => {
    render(view(false));
    expect(unload()).toBe(false);
    edit();
    expect(unload()).toBe(true);
  });

  it('asks nothing when nothing was changed', async () => {
    render(view(false));
    const a = railLink();
    a.addEventListener('click', (e) => e.preventDefault());
    const reached = vi.fn();
    a.addEventListener('click', reached);
    fireEvent.click(a);
    expect(reached).toHaveBeenCalled();
    await settle();
    expect(question()).toBeNull();
  });

  it('leaves a link that opens elsewhere alone', () => {
    render(view(false));
    edit();
    const a = railLink();
    a.target = '_blank';
    const reached = vi.fn((e: Event) => e.preventDefault());
    a.addEventListener('click', reached);
    fireEvent.click(a);
    expect(reached).toHaveBeenCalled();
    expect(question()).toBeNull();
  });
});

describe('leaving once it is saved', () => {
  it('a saved lineup asks nothing', async () => {
    write.entries.mockResolvedValue({ success: true, data: { version: 9 } });
    render(<LineupBuilder data={fx.lineup} load="ready" phone={false} />);
    FORMS[0]!.edit();
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(nav.refresh).toHaveBeenCalled());
    await waitFor(() => expect(unload()).toBe(false));
  });

  it('a saved event opens its desk without a question', async () => {
    write.update.mockResolvedValue({ success: true, data: { version: 9 } });
    render(<EventForm data={fx.form.edit} phone={false} />);
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'New name' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(nav.push).toHaveBeenCalledWith(`/golf/dashboard/tournaments/${fx.form.edit.eventId}`));
    expect(question()).toBeNull();
    expect(unload()).toBe(false);
  });

  it('a saved reflection asks nothing', async () => {
    write.reflect.mockResolvedValue({ success: true });
    render(<PlayerEvent data={unwritten} load="ready" phone={false} />);
    FORMS[2]!.edit();
    fireEvent.click(screen.getByRole('button', { name: 'Save reflection' }));
    await waitFor(() => expect(unload()).toBe(false));
  });
});

it('Cancel on the event form asks, as its other ways out do', () => {
  render(<EventForm data={fx.form.create} phone={false} />);
  FORMS[1]!.edit();
  fireEvent.click(screen.getByRole('link', { name: 'Cancel' }));
  expect(question()).toBeInTheDocument();
  answer('Discard');
  expect(nav.push.mock.calls).toEqual([['/golf/dashboard/tournaments']]);
});

const sheet = () => document.querySelector<HTMLDialogElement>('dialog[open]')!;
const escape = () => fireEvent(sheet(), new Event('cancel', { cancelable: true }));

describe('closing a sheet with something in it', () => {
  it('Import results asks once there is something to lose, by Escape as by its X, and comes back as it was', async () => {
    const onClose = vi.fn();
    render(<ImportResults open onClose={onClose} data={fx.desks.e33!} />);
    fireEvent.click(within(sheet()).getByRole('radio', { name: 'Paste' }));
    fireEvent.change(within(sheet()).getByLabelText('Paste the results'), { target: { value: 'Pos\tPlayer\tR1' } });
    escape();
    expect(question()).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    answer('Keep editing');
    await waitFor(() => expect((within(sheet()).getByLabelText('Paste the results') as HTMLTextAreaElement).value).toBe('Pos\tPlayer\tR1'));
    escape();
    answer('Discard');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('Import results closes at once with nothing in it', () => {
    const onClose = vi.fn();
    render(<ImportResults open onClose={onClose} data={fx.desks.e33!} />);
    escape();
    expect(question()).toBeNull();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('the field asks after a change and not before one', () => {
    const onClose = vi.fn();
    render(<FieldSheet open onClose={onClose} event={fx.desks.e33!.event} />);
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Add a team' }));
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Cancel' }));
    expect(question()).toBeInTheDocument();
    answer('Discard');
    expect(onClose).toHaveBeenCalledTimes(1);
    cleanup();
    render(<FieldSheet open onClose={onClose} event={fx.desks.e33!.event} />);
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
