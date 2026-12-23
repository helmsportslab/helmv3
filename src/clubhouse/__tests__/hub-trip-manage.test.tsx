import { LazyMotion, domAnimation } from 'motion/react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Team Hub, Travel: a coach can edit and delete a trip (swap audit section 14, D2). The screen is driven with fake
 * writes; the live writes are checked on their own against mocked actions, for the payload each action receives.
 */

const hapticSpy = vi.hoisted(() => vi.fn());
vi.mock('../lib/haptics', () => ({ haptic: hapticSpy }));
const track = vi.hoisted(() => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('../lib/track', () => track);
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));
// What the live writes import: the actions.
const travel = vi.hoisted(() => ({
  createGolfTravelItinerary: vi.fn(),
  getTravelerClassConflicts: vi.fn(),
  updateGolfTravelItinerary: vi.fn(),
  deleteGolfTravelItinerary: vi.fn(),
}));
vi.mock('@/app/golf/actions/travel', () => travel);
vi.mock('@/app/golf/actions/communication', () => ({ acknowledgeAnnouncement: vi.fn() }));
vi.mock('@/app/golf/actions/announcements', () => ({ createEnrichedAnnouncement: vi.fn(), deleteAnnouncement: vi.fn(), updateAnnouncement: vi.fn() }));
vi.mock('@/app/golf/actions/documents', () => ({ createGolfDocument: vi.fn(), deleteGolfDocument: vi.fn(), getPreviewUrl: vi.fn(), uploadGolfDocument: vi.fn() }));
vi.mock('@/app/golf/actions/calendar-events', () => ({ respondToEvent: vi.fn(), updateGolfEvent: vi.fn() }));
vi.mock('@/app/golf/actions/tasks', () => ({ completeTask: vi.fn(), uncompleteTask: vi.fn(), createTask: vi.fn(), deleteTask: vi.fn() }));

import { formatters, trip as hubTrip } from '../data/hub';
import { TeamHub } from '../screens/hub/TeamHub';
import { LIVE_HUB_WRITES, type ChHubWrites } from '../screens/hub/writes';
import { ToastProvider } from '../ui/Toast';
import { PREVIEW_HUB_COACH, PREVIEW_HUB_PLAYER } from '../preview/fixtures-hub';
import type { ChTeamHub } from '../data/hub';
import './dialog-polyfill';

const ok = () => Promise.resolve({ success: true });
const SEA = 'Seahawk Intercollegiate';
const CFI = 'Carolina Fall Invitational';

function writes(over: Partial<ChHubWrites> = {}): ChHubWrites {
  return {
    reply: vi.fn(ok),
    acknowledge: vi.fn(ok),
    completeTask: vi.fn(ok),
    uncompleteTask: vi.fn(ok),
    setTravelers: vi.fn(ok),
    travelerClasses: vi.fn(() => Promise.resolve({ success: true, data: { classes: [], partial: false } })),
    openDocument: vi.fn(() => Promise.resolve({ success: true, data: { url: 'https://files.example/d1' } })),
    postAnnouncement: vi.fn(() => Promise.resolve({ success: true, data: { announcementId: 'n' } })),
    editAnnouncement: vi.fn(ok),
    deleteAnnouncement: vi.fn(ok),
    assignTask: vi.fn(ok),
    deleteTask: vi.fn(ok),
    planTrip: vi.fn(ok),
    editTrip: vi.fn(ok),
    deleteTrip: vi.fn(ok),
    uploadDocument: vi.fn(ok),
    editDocument: vi.fn(ok),
    replaceDocument: vi.fn(ok),
    deleteDocument: vi.fn(ok),
    ...over,
  };
}

function show(data: ChTeamHub = PREVIEW_HUB_COACH, w: ChHubWrites = writes()) {
  const user = userEvent.setup();
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse">
          <TeamHub data={data} writes={w} initialTab="travel" viewerName="Maya Reyes" />
        </div>
      </ToastProvider>
    </LazyMotion>,
  );
  return { user, w };
}

type User = ReturnType<typeof userEvent.setup>;
const code = (c: string) => document.querySelector(`[data-ch-code="${c}"]`);
/** The trip Travel shows in forest (SPEC 5): the one Edit trip opens. */
const shownTrip = () => document.querySelector('.ch-hn-focal [id^="ch-hn-trip-"]')?.textContent ?? null;
/** Opens a trip on Travel from Later trips, unless it is the one shown. */
const showTrip = async (user: User, trip: string) => {
  if (shownTrip() === trip) return;
  const later = screen.getByRole('heading', { name: 'Later trips' }).closest('section')!;
  await user.click(within(later).getByRole('button', { name: new RegExp(`^${trip}`) }));
  await waitFor(() => expect(shownTrip()).toBe(trip));
};
/** Edit trip: open the trip, then its forest card's Edit trip. */
const openEdit = async (user: User, trip: string) => {
  await showTrip(user, trip);
  await user.click(within(document.querySelector<HTMLElement>('.ch-hn-focal')!).getByRole('button', { name: 'Edit trip' }));
};
/** Delete: a trip in Later trips carries its own Delete; the shown one is reached by opening another. */
const openDelete = async (user: User, trip: string) => {
  if (shownTrip() === trip) {
    const later = screen.getByRole('heading', { name: 'Later trips' }).closest('section')!;
    await user.click(within(later).getAllByRole('button').find((b) => !b.getAttribute('aria-label'))!);
  }
  await user.click(screen.getByRole('button', { name: `Delete ${trip}` }));
};
const editSheet = async () => within(await screen.findByRole('dialog', { name: 'Edit trip' }));
/** A date field set the way a person picks one: the value changes and the change is announced. */
function fireDate(input: HTMLInputElement, value: string) {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  set.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

beforeEach(() => {
  hapticSpy.mockClear();
  track.chReport.mockClear();
  router.refresh.mockClear();
  for (const f of Object.values(travel)) f.mockReset();
});

describe('Team Hub · Travel · who can edit and delete', () => {
  it('a coach can edit and delete every trip: the shown one has Edit trip, each later one its Delete', async () => {
    const { user } = show();
    for (const [trip, other] of [[CFI, SEA], [SEA, CFI]] as const) {
      await showTrip(user, trip);
      expect(within(document.querySelector<HTMLElement>('.ch-hn-focal')!).getByRole('button', { name: 'Edit trip' })).toBeTruthy();
      expect(screen.getByRole('button', { name: `Delete ${other}` })).toBeTruthy();
    }
  });

  it('a coach can delete a trip that is the only one', () => {
    show({ ...PREVIEW_HUB_COACH, trips: { rows: PREVIEW_HUB_COACH.trips.rows.filter((t) => t.name === CFI), error: false } });
    expect(screen.getByRole('button', { name: `Delete ${CFI}` })).toBeTruthy();
  });

  it('a player can neither edit nor delete a trip', () => {
    show(PREVIEW_HUB_PLAYER);
    expect(screen.getAllByText(SEA).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /^More for / })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Delete / })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Edit/ })).toBeNull();
  });
});

describe('Team Hub · Travel · CH-10504 CH-10009 Delete a trip (D2)', () => {
  it('CH-10504 asks first (silently: the warning plays when the delete lands), names the trip, says what goes with it, and Cancel (focused) sends nothing', async () => {
    const { user, w } = show();
    await openDelete(user, SEA);
    expect(hapticSpy).not.toHaveBeenCalledWith('warning');
    const ask = await screen.findByRole('alertdialog', { name: `Delete “${SEA}”?` });
    expect(code('CH-10504')).toBe(ask);
    expect(ask.textContent).toMatch(/expenses and budgets are deleted with it/);
    expect(ask.textContent).toMatch(/calendar event stays/);
    expect(w.deleteTrip).not.toHaveBeenCalled();
    await waitFor(() => expect(document.activeElement).toBe(within(ask).getByRole('button', { name: 'Cancel' })));
    await user.click(within(ask).getByRole('button', { name: 'Cancel' }));
    expect(w.deleteTrip).not.toHaveBeenCalled();
    expect(screen.getAllByText(SEA).length).toBeGreaterThan(0);
  });

  it('says nothing of expenses on a trip that has none (HUB-C37)', async () => {
    const { user } = show({ ...PREVIEW_HUB_COACH, trips: { error: false, rows: PREVIEW_HUB_COACH.trips.rows.map((t) => ({ ...t, costs: false })) } });
    await openDelete(user, SEA);
    const ask = await screen.findByRole('alertdialog', { name: `Delete “${SEA}”?` });
    expect(ask.textContent).not.toMatch(/expenses|budgets/);
    expect(ask.textContent).toMatch(/The calendar event stays\./);
  });

  it('Delete calls deleteTrip with the trip, the trip leaves the page at once, and the page reads again', async () => {
    const { user, w } = show();
    await openDelete(user, SEA);
    await user.click(within(await screen.findByRole('alertdialog', { name: /^Delete “.+”\?$/ })).getByRole('button', { name: 'Delete trip' }));

    await waitFor(() => expect(w.deleteTrip).toHaveBeenCalledWith('sea', true));
    expect(w.deleteTrip).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByText(SEA)).toBeNull());
    expect(await screen.findByText(`Deleted ${SEA}`)).toBeTruthy();
    expect(hapticSpy).toHaveBeenCalledWith('warning');
    expect(router.refresh).toHaveBeenCalled();
    // The other trip is untouched.
    expect(screen.getAllByText(CFI).length).toBeGreaterThan(0);
  });

  it('CH-10009 a refused delete says so with the reason, keeps the trip, and Retry sends it again', async () => {
    const deleteTrip = vi.fn().mockImplementationOnce(() => Promise.resolve({ success: false, error: 'Not authorized for this team' })).mockImplementationOnce(ok);
    const { user } = show(PREVIEW_HUB_COACH, writes({ deleteTrip }));
    await openDelete(user, SEA);
    await user.click(within(await screen.findByRole('alertdialog', { name: /^Delete “.+”\?$/ })).getByRole('button', { name: 'Delete trip' }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toMatch(/Couldn’t delete Seahawk Intercollegiate/);
    expect(alert.textContent).toMatch(/Not authorized for this team/);
    expect(code('CH-10009')).not.toBeNull();
    expect(screen.getAllByText(SEA).length).toBeGreaterThan(0);
    expect(hapticSpy).toHaveBeenCalledWith('error');
    expect(track.chReport).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ action: 'hub.delete' }));

    // The toast moves into the open dialog once it is up, so the button is found again.
    await user.click(await screen.findByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(deleteTrip).toHaveBeenCalledTimes(2));
    expect(deleteTrip).toHaveBeenLastCalledWith('sea', true);
    await waitFor(() => expect(screen.queryByText(SEA)).toBeNull());
  });

  it('deleting the next trip promotes the one after it', async () => {
    const { user } = show();
    await openDelete(user, CFI);
    await user.click(within(await screen.findByRole('alertdialog', { name: /^Delete “.+”\?$/ })).getByRole('button', { name: 'Delete trip' }));
    await waitFor(() => expect(screen.queryByText(CFI)).toBeNull());
    expect(shownTrip()).toBe(SEA);
    // Home's focal card counts down to the one after it now.
    await user.click(screen.getByRole('tab', { name: 'Home' }));
    await waitFor(() => expect(shownTrip()).toBe(SEA));
    expect(screen.queryByText(CFI)).toBeNull();
  });
});

describe('Team Hub · Travel · CH-10013 CH-10103 CH-10104 CH-10105 CH-10106 Edit a trip (D2)', () => {
  it('opens on the trip as saved, dates and times included', async () => {
    const { user } = show();
    await openEdit(user, SEA);
    const d = await editSheet();
    expect((d.getByLabelText('Trip') as HTMLInputElement).value).toBe(SEA);
    expect((d.getByLabelText('Where') as HTMLInputElement).value).toBe('Country Club of Landfall · Wilmington, NC');
    expect(d.getByRole('radio', { name: 'Bus' })).toHaveAttribute('aria-checked', 'true');
    expect((d.getByLabelText('Departs') as HTMLInputElement).value).toBe('2026-11-14');
    expect((d.getByLabelText('From Optional') as HTMLInputElement).value).toBe('Finley lot');
    expect((d.getByLabelText('Returns') as HTMLInputElement).value).toBe('2026-11-16');
    expect((d.getByLabelText('Hotel Optional') as HTMLInputElement).value).toBe('Hotel Ballast');
    const leaveAt = d.getByLabelText('Departure time') as HTMLInputElement;
    const backAt = d.getByLabelText('Return time') as HTMLInputElement;
    expect(leaveAt.value).toBe('11:00');
    // This trip has no return time saved.
    expect(backAt.value).toBe('');
  });

  it('Save calls editTrip with every field, then closes, says so and reads the page again', async () => {
    const { user, w } = show();
    await openEdit(user, SEA);
    const d = await editSheet();
    await user.clear(d.getByLabelText('Hotel Optional'));
    await user.type(d.getByLabelText('Hotel Optional'), 'Hotel Ballast Wilmington');
    await user.click(d.getByRole('radio', { name: 'Van' }));
    fireDate(d.getByLabelText('Returns') as HTMLInputElement, '2026-11-17');
    await user.click(d.getByRole('button', { name: 'Save changes' }));

    await waitFor(() =>
      expect(w.editTrip).toHaveBeenCalledWith({
        id: 'sea',
        name: SEA,
        destination: 'Country Club of Landfall · Wilmington, NC',
        transport: 'van',
        departDate: '2026-11-14',
        departTime: '11:00',
        from: 'Finley lot',
        returnDate: '2026-11-17',
        returnTime: '',
        hotel: 'Hotel Ballast Wilmington',
        notes: '',
      }, true),
    );
    expect(await screen.findByText(`${SEA} updated`)).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Edit trip' })).toBeNull());
    expect(router.refresh).toHaveBeenCalled();
    expect(hapticSpy).toHaveBeenCalledWith('success');
  });

  it('HUB-C15 the six details can be added and changed, and only those are sent', async () => {
    const { user, w } = show();
    await openEdit(user, SEA);
    const d = await editSheet();
    expect(d.queryByLabelText('Flight details Optional')).toBeNull();
    await user.click(d.getByRole('radio', { name: 'Flight' }));
    const typed: Array<[string, string]> = [
      ['Hotel address Optional', '1 Main St'],
      ['Hotel phone Optional', '555-0100'],
      ['Flight details Optional', 'Lands 4:05 PM'],
      ['Rooms Optional', 'Two to a room'],
      ['Uniform Optional', 'Navy polo'],
      ['Gear Optional', 'Rain jacket, umbrella'],
    ];
    for (const [label, text] of typed) {
      await user.clear(d.getByLabelText(label));
      await user.type(d.getByLabelText(label), text);
    }
    await user.click(d.getByRole('button', { name: 'Save changes' }));
    await waitFor(() =>
      expect(w.editTrip).toHaveBeenCalledWith(
        expect.objectContaining({ details: { hotelAddress: '1 Main St', hotelPhone: '555-0100', flight: 'Lands 4:05 PM', rooms: 'Two to a room', uniform: 'Navy polo', gear: 'Rain jacket, umbrella' } }),
        true,
      ),
    );
  });

  it('HUB-C10 with the switch off, Save tells nobody', async () => {
    const { user, w } = show();
    await openEdit(user, SEA);
    const d = await editSheet();
    await user.clear(d.getByLabelText('Hotel Optional'));
    await user.type(d.getByLabelText('Hotel Optional'), 'Hotel Ballast');
    await user.click(d.getByRole('switch', { name: 'Tell the travelers' }));
    await user.click(d.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(w.editTrip).toHaveBeenCalledWith(expect.objectContaining({ hotel: 'Hotel Ballast' }), false));
  });

  it('a wrong date and a wrong time can be fixed: the changed values are what is sent', async () => {
    const { user, w } = show();
    await openEdit(user, CFI);
    const d = await editSheet();
    fireDate(d.getByLabelText('Departs') as HTMLInputElement, '2026-11-04');
    const leaveAt = d.getByLabelText('Departure time') as HTMLInputElement;
    fireDate(leaveAt, '13:30');
    await user.click(d.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(w.editTrip).toHaveBeenCalledWith(expect.objectContaining({ id: 'cfi', departDate: '2026-11-04', departTime: '13:30', returnDate: '2026-11-05', returnTime: '17:00' }), true));
  });

  it('CH-8509 I-79 closing Edit trip with changes asks first: Keep editing brings them back, Discard puts the trip back as saved', async () => {
    const { user, w } = show();
    const ask = () => screen.findByRole('dialog', { name: 'Discard your changes?' });
    await openEdit(user, SEA);
    let d = await editSheet();
    await user.click(d.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(document.querySelector('dialog[open]')).toBeNull());

    await openEdit(user, SEA);
    d = await editSheet();
    const saved = (d.getByLabelText('Trip') as HTMLInputElement).value;
    await user.type(d.getByLabelText('Trip'), ' 2026');
    await user.click(d.getByRole('button', { name: 'Close' }));
    await user.click(within(await ask()).getByRole('button', { name: 'Keep editing' }));
    d = await editSheet();
    expect((d.getByLabelText('Trip') as HTMLInputElement).value).toBe(`${saved} 2026`);
    await user.click(d.getByRole('button', { name: 'Cancel' }));
    await user.click(within(await ask()).getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(document.querySelector('dialog[open]')).toBeNull());
    expect(w.editTrip).not.toHaveBeenCalled();
    await openEdit(user, SEA);
    expect(((await editSheet()).getByLabelText('Trip') as HTMLInputElement).value).toBe(saved);
  });

  it('CH-10013 a refused save shows the reason, keeps the sheet with what was typed, and Retry sends it again', async () => {
    const editTrip = vi.fn().mockImplementationOnce(() => Promise.resolve({ success: false, error: 'Invalid travel itinerary data. Please check your inputs.' })).mockImplementationOnce(ok);
    const { user } = show(PREVIEW_HUB_COACH, writes({ editTrip }));
    await openEdit(user, SEA);
    const d = await editSheet();
    await user.clear(d.getByLabelText('Trip'));
    await user.type(d.getByLabelText('Trip'), 'Seahawk Classic');
    await user.click(d.getByRole('button', { name: 'Save changes' }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toMatch(/Couldn’t update Seahawk Classic/);
    expect(alert.textContent).toMatch(/Invalid travel itinerary data/);
    expect(code('CH-10013')).not.toBeNull();
    expect(screen.getByRole('dialog', { name: 'Edit trip' })).toBeTruthy();
    expect((d.getByLabelText('Trip') as HTMLInputElement).value).toBe('Seahawk Classic');
    expect(hapticSpy).toHaveBeenCalledWith('error');
    expect(track.chReport).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ action: 'hub.editTrip' }));
    expect(router.refresh).not.toHaveBeenCalled();

    await user.click(await screen.findByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(editTrip).toHaveBeenCalledTimes(2));
    expect(editTrip).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'sea', name: 'Seahawk Classic' }), true);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Edit trip' })).toBeNull());
  });

  it('CH-10103 CH-10104 CH-10105 CH-10106 a trip needs a name, a place and a leaving day, and the return cannot be before it; nothing is sent until it does', async () => {
    const { user, w } = show();
    await openEdit(user, SEA);
    const d = await editSheet();
    await user.clear(d.getByLabelText('Trip'));
    await user.type(d.getByLabelText('Trip'), 'Ab');
    await user.clear(d.getByLabelText('Where'));
    await user.clear(d.getByLabelText('Departs'));
    await user.click(d.getByRole('button', { name: 'Save changes' }));

    expect(d.getByText('Name the trip, at least three characters.')).toBeTruthy();
    expect(d.getByText('Where is the team going?')).toBeTruthy();
    expect(d.getByText('Pick the day the team leaves.')).toBeTruthy();
    expect(code('CH-10103')).not.toBeNull();
    expect(code('CH-10104')).not.toBeNull();
    expect(code('CH-10105')).not.toBeNull();
    expect(hapticSpy).not.toHaveBeenCalledWith('warning');
    expect(w.editTrip).not.toHaveBeenCalled();

    await user.type(d.getByLabelText('Trip'), 'c');
    await user.type(d.getByLabelText('Where'), 'Landfall');
    fireDate(d.getByLabelText('Departs') as HTMLInputElement, '2026-11-20');
    await user.click(d.getByRole('button', { name: 'Save changes' }));
    expect(d.getByText('The return can’t be before the departure.')).toBeTruthy();
    expect(code('CH-10106')).not.toBeNull();
    expect(w.editTrip).not.toHaveBeenCalled();
  });

  it('opening a different trip starts from that trip, not the last one', async () => {
    const { user } = show();
    await openEdit(user, SEA);
    let d = await editSheet();
    expect((d.getByLabelText('Trip') as HTMLInputElement).value).toBe(SEA);
    await user.click(d.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Edit trip' })).toBeNull());
    await openEdit(user, CFI);
    d = await editSheet();
    expect((d.getByLabelText('Trip') as HTMLInputElement).value).toBe(CFI);
    expect((d.getByLabelText('Hotel Optional') as HTMLInputElement).value).toBe('Mid Pines Inn');
    expect((d.getByLabelText('Returns') as HTMLInputElement).value).toBe('2026-11-05');
  });
});

describe('Team Hub · Travel · the loader gives Edit the trip as saved', () => {
  const f = formatters('America/New_York', new Date('2026-10-20T12:00:00Z'));
  const row = (over: Record<string, unknown> = {}) =>
    hubTrip(
      {
        id: 'x',
        event_id: null,
        event_name: 'Seahawk',
        destination: 'Wilmington',
        transportation_type: 'bus',
        departure_date: '2026-11-14',
        departure_time: '11:00:00',
        departure_location: 'Finley lot',
        return_date: '2026-11-16',
        return_time: '17:30:00',
        hotel_name: null,
        hotel_address: null,
        hotel_phone: null,
        gear_list: null,
        room_assignments: null,
        notes: null,
        flight_info: null,
        uniform_requirements: null,
        ...over,
      },
      f,
      '2026-10-20',
      { travelers: null, count: null, mine: null },
    );

  it('carries the departure time, return day and return time as HH:MM and YYYY-MM-DD, beside the words', () => {
    expect(row()).toMatchObject({ departDate: '2026-11-14', departTime: '11:00', returnDate: '2026-11-16', returnTime: '17:30', depart: expect.stringContaining('11:00'), back: expect.stringContaining('5:30') });
  });

  it('gives null for what is not set', () => {
    expect(row({ departure_time: null, return_date: null, return_time: null })).toMatchObject({ departTime: null, returnDate: null, returnTime: null });
  });
});

describe('Team Hub · Travel · the live trip writes (D2)', () => {
  const edit = {
    id: 'sea',
    name: '  Seahawk Classic ',
    destination: ' Landfall ',
    transport: 'van' as const,
    departDate: '2026-11-14',
    departTime: '11:00',
    from: ' Finley lot ',
    returnDate: '2026-11-16',
    returnTime: '',
    hotel: ' ',
    notes: ' Bus leaves on time ',
  };

  it('HUB-C15 editTrip sends the details that changed, a blank one clearing it, and no other', async () => {
    travel.updateGolfTravelItinerary.mockResolvedValue({ success: true });
    await LIVE_HUB_WRITES.editTrip({ ...edit, details: { hotelAddress: ' 1 Main St ', hotelPhone: '', uniform: 'Navy', gear: 'Rain jacket, umbrella', rooms: ' ', flight: 'AA 12' } });
    expect(travel.updateGolfTravelItinerary).toHaveBeenLastCalledWith(
      expect.objectContaining({ hotel_address: '1 Main St', hotel_phone: '', uniform_requirements: 'Navy', gear_list: 'Rain jacket, umbrella', room_assignments: '', flight_info: 'AA 12' }),
    );
    await LIVE_HUB_WRITES.editTrip({ ...edit, details: { gear: '' } });
    const sent = travel.updateGolfTravelItinerary.mock.lastCall![0] as Record<string, unknown>;
    expect(sent.gear_list).toBe('');
    expect('room_assignments' in sent).toBe(false);
  });

  it('editTrip sends every field, trimmed, to updateGolfTravelItinerary; a blank clears one', async () => {
    travel.updateGolfTravelItinerary.mockResolvedValue({ success: true });
    await LIVE_HUB_WRITES.editTrip(edit);
    expect(travel.updateGolfTravelItinerary).toHaveBeenCalledWith({
      id: 'sea',
      event_name: 'Seahawk Classic',
      destination: 'Landfall',
      transportation_type: 'van',
      departure_date: '2026-11-14',
      departure_time: '11:00',
      departure_location: 'Finley lot',
      return_date: '2026-11-16',
      // A blank clears the field (the action turns '' into null).
      return_time: '',
      hotel_name: '',
      notes: 'Bus leaves on time',
      tell_travelers: false,
    });
  });

  it('editTrip leaves out a transport the trip never had, so its own is kept', async () => {
    travel.updateGolfTravelItinerary.mockResolvedValue({ success: true });
    await LIVE_HUB_WRITES.editTrip({ ...edit, transport: null });
    expect(travel.updateGolfTravelItinerary.mock.calls[0]![0]).not.toHaveProperty('transportation_type');
  });

  it('deleteTrip calls deleteGolfTravelItinerary with the trip and returns its answer', async () => {
    travel.deleteGolfTravelItinerary.mockResolvedValue({ success: false, error: 'Itinerary not found' });
    await expect(LIVE_HUB_WRITES.deleteTrip('sea', true)).resolves.toEqual({ success: false, error: 'Itinerary not found' });
    expect(travel.deleteGolfTravelItinerary).toHaveBeenCalledWith('sea', true);
  });
});
