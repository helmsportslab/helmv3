// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LazyMotion, domAnimation } from 'motion/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ChTeamHub } from '../../../data/hub';
import { PREVIEW_HUB_COACH } from '../../../preview/fixtures-hub';
import { ToastProvider } from '../../../ui/Toast';
import { TeamHub } from '../TeamHub';
import '../../../__tests__/dialog-polyfill';
import type { ChHubWrites } from '../writes';

/** team-hub-01, 10, 11: a trip keeps its own travelers, and the coach can choose them. */

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/golf/dashboard/team-hub',
  useSearchParams: () => new URLSearchParams(),
}));

afterEach(cleanup);

const ok = () => Promise.resolve({ success: true });
const kept = () => Promise.resolve({ success: true, data: { kept: true } });
const noClasses = () => Promise.resolve({ success: true, data: { classes: [], partial: false } });

function show(data: ChTeamHub, over: Partial<ChHubWrites> = {}) {
  const w = {
    planTrip: vi.fn(() => Promise.resolve({ success: true, data: { id: 'new-trip' } })),
    setTravelers: vi.fn(ok),
    setTripTravelers: vi.fn(kept),
    travelerClasses: vi.fn(noClasses),
    editTrip: vi.fn(ok),
    ...over,
  } as unknown as ChHubWrites;
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse">
          <TeamHub data={data} writes={w} initialTab="travel" viewerName="Maya Reyes" />
        </div>
      </ToastProvider>
    </LazyMotion>,
  );
  return { w, user: userEvent.setup() };
}

const first = PREVIEW_HUB_COACH.trips.rows[0]!;
const withFirst = (over: Partial<typeof first>): ChTeamHub => ({ ...PREVIEW_HUB_COACH, trips: { ...PREVIEW_HUB_COACH.trips, rows: [{ ...first, ...over }] } });
const travelersCard = () => within(screen.getByRole('region', { name: 'Travelers' }));
const code = (c: string) => document.querySelector(`[data-ch-code="${c}"]`);

async function openPlan(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Plan a trip' }));
  return within(await screen.findByRole('dialog', { name: 'Plan a trip' }));
}

describe('Travelers on a trip', () => {
  it('Edit opens the trip’s own list, and saving it sends the players left on', async () => {
    const { w, user } = show(withFirst({}));
    await user.click(travelersCard().getByRole('button', { name: 'Edit' }));
    const d = within(await screen.findByRole('dialog', { name: 'Edit travelers' }));
    expect(d.getByRole('radio', { name: 'Choose players' }).getAttribute('aria-checked')).toBe('true');
    const ids = first.travelerIds!;
    const off = PREVIEW_HUB_COACH.players.find((p) => p.id === ids[0])!;
    expect(d.getByRole('button', { name: new RegExp(off.name) }).getAttribute('aria-pressed')).toBe('true');
    await user.click(d.getByRole('button', { name: new RegExp(off.name) }));
    await user.click(d.getByRole('button', { name: 'Save travelers' }));
    expect(w.setTripTravelers).toHaveBeenCalledWith(first.id, { wholeTeam: false, playerIds: ids.slice(1) });
    expect(w.setTravelers).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Edit travelers' })).toBeNull());
  });

  it('CH-10111 an empty list is refused; CH-10014 a failed save keeps the choices', async () => {
    const { w, user } = show(withFirst({ wholeTeam: true }), { setTripTravelers: vi.fn(() => Promise.resolve({ success: false, error: 'No luck.' })) });
    await user.click(travelersCard().getByRole('button', { name: 'Edit' }));
    const d = within(await screen.findByRole('dialog', { name: 'Edit travelers' }));
    await user.click(d.getByRole('radio', { name: 'Choose players' }));
    await user.click(d.getByRole('button', { name: 'Save travelers' }));
    expect(code('CH-10111')?.getAttribute('role')).toBe('alert');
    expect(w.setTripTravelers).not.toHaveBeenCalled();
    const eli = PREVIEW_HUB_COACH.players[0]!;
    await user.click(d.getByRole('button', { name: new RegExp(eli.name) }));
    expect(code('CH-10111')).toBeNull();
    await user.click(d.getByRole('button', { name: 'Save travelers' }));
    await waitFor(() => expect(code('CH-10014')).toBeTruthy());
    expect(d.getByRole('button', { name: new RegExp(eli.name) }).getAttribute('aria-pressed')).toBe('true');
  });

  it('a list that can’t be kept yet is not called saved', async () => {
    const { user } = show(withFirst({}), { setTripTravelers: vi.fn(() => Promise.resolve({ success: true, data: { kept: false } })) });
    await user.click(travelersCard().getByRole('button', { name: 'Edit' }));
    const d = within(await screen.findByRole('dialog', { name: 'Edit travelers' }));
    await user.click(d.getByRole('button', { name: 'Save travelers' }));
    await waitFor(() => expect(code('CH-10014')).toBeTruthy());
    expect(screen.getByRole('dialog', { name: 'Edit travelers' })).toBeTruthy();
  });

  it('a whole-team trip says Whole team, not that its travelers didn’t load', () => {
    show(withFirst({ eventId: null, wholeTeam: true, travelers: null, travelerIds: null, travelerCount: null }));
    expect(travelersCard().getByText(/Whole team/)).toBeTruthy();
    expect(travelersCard().queryByText(/didn’t load/)).toBeNull();
  });

  it('travelers that didn’t load say so, and can’t be edited over', () => {
    show(withFirst({ travelers: null, travelerIds: null, travelerCount: null }));
    expect(travelersCard().getByText(/didn’t load/)).toBeTruthy();
    expect(travelersCard().queryByRole('button', { name: 'Edit' })).toBeNull();
  });
});

describe('Plan a trip', () => {
  const event = PREVIEW_HUB_COACH.tripEvents.rows[0]!;
  const asTournament = (over: Partial<ChTeamHub> = {}): ChTeamHub => ({
    ...PREVIEW_HUB_COACH,
    trips: { rows: [], error: false },
    tripEvents: { rows: PREVIEW_HUB_COACH.tripEvents.rows.map((e) => ({ ...e, tournament: true })), error: false },
    ...over,
  });

  it('without an event the coach can choose players, and the trip keeps that list', async () => {
    const { w, user } = show(PREVIEW_HUB_COACH);
    const d = await openPlan(user);
    await user.click(d.getByRole('radio', { name: /No calendar event/ }));
    await user.click(d.getByRole('button', { name: 'Next: Travelers' }));
    await user.click(d.getByRole('radio', { name: 'Choose players' }));
    await user.click(d.getByRole('button', { name: 'Next: Logistics' }));
    expect(code('CH-10111')).toBeTruthy();
    const eli = PREVIEW_HUB_COACH.players[0]!;
    await user.click(d.getByRole('button', { name: new RegExp(eli.name) }));
    await user.click(d.getByRole('button', { name: 'Next: Logistics' }));
    await user.type(d.getByRole('textbox', { name: 'Trip' }), 'Pinehurst weekend');
    await user.type(d.getByRole('textbox', { name: 'Where' }), 'Pinehurst');
    await user.type(d.getByLabelText('Departs'), '2026-11-14');
    await user.click(d.getByRole('button', { name: 'Next: Itinerary' }));
    expect(d.getByText('1 player')).toBeTruthy();
    await user.click(d.getByRole('button', { name: 'Publish' }));
    await waitFor(() => expect(w.setTripTravelers).toHaveBeenCalledWith('new-trip', { wholeTeam: false, playerIds: [eli.id] }));
    expect(w.setTravelers).not.toHaveBeenCalled();
  });

  it('opens on the next tournament with no trip, already filled in, and its invitees become the trip’s own list', async () => {
    const { w, user } = show(asTournament());
    const d = await openPlan(user);
    expect(d.getByRole('radio', { name: new RegExp(event.title) }).getAttribute('aria-checked')).toBe('true');
    await user.click(d.getByRole('button', { name: 'Next: Travelers' }));
    await user.click(d.getByRole('button', { name: 'Next: Logistics' }));
    expect((d.getByRole('textbox', { name: 'Trip' }) as HTMLInputElement).value).toBe(event.title);
    await user.click(d.getByRole('button', { name: 'Next: Itinerary' }));
    await user.click(d.getByRole('button', { name: 'Publish' }));
    await waitFor(() => expect(w.setTripTravelers).toHaveBeenCalledWith('new-trip', { wholeTeam: false, playerIds: event.invited }));
  });

  it('skips a tournament that has a trip, and changing the event changes what it filled in', async () => {
    const second = PREVIEW_HUB_COACH.tripEvents.rows[1]!;
    const { user } = show(asTournament({ trips: { rows: [{ ...first, eventId: event.id }], error: false } }));
    const d = await openPlan(user);
    expect(d.getByRole('radio', { name: new RegExp(second.title) }).getAttribute('aria-checked')).toBe('true');
    await user.click(d.getByRole('radio', { name: new RegExp(event.title) }));
    await user.click(d.getByRole('button', { name: 'Next: Travelers' }));
    await user.click(d.getByRole('button', { name: 'Next: Logistics' }));
    expect((d.getByRole('textbox', { name: 'Trip' }) as HTMLInputElement).value).toBe(event.title);
    expect((d.getByLabelText('Departs') as HTMLInputElement).value).toBe(event.date);
  });
});
