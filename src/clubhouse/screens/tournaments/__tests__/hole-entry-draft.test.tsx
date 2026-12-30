// @vitest-environment jsdom
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChTourDeskData } from '../types';
import { COURSE, ROSTER, event } from '../import/__tests__/fixtures';
import { ClubhouseMarker } from '../../../shell/context';
import { CH_DRAFT_PREFIX } from '../../../lib/use-local-draft';
import '../../../__tests__/dialog-polyfill';

const save = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }) }));
vi.mock('@/app/golf/actions/tournaments-import', () => ({ importTournamentResults: save }));
vi.mock('../../../ui/Toast', async (orig) => ({ ...(await orig<typeof import('../../../ui/Toast')>()), useToast: () => vi.fn(), useDelayedToast: () => () => () => {} }));

const { HoleEntry } = await import('../HoleEntry');

/** KB-3 (owner pick, 3 Dec 2026): Enter holes keeps what is typed on this device until it saves. */
beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  save.mockReset().mockResolvedValue({ success: true, data: { kept: [] } });
});
afterEach(() => {
  act(() => vi.runOnlyPendingTimers());
  vi.useRealTimers();
  cleanup();
  localStorage.clear();
});
const user = () => userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

const desk = (): ChTourDeskData => ({ now: '2026-10-21T18:00:00Z', timezone: 'America/New_York', teamName: 'Demo University', event: event(), players: ROSTER, courses: { pin: COURSE }, holes: null, findings: [], story: null, review: null, travel: null, adviceGivers: [], previous: null, errors: {} });
const dialog = () => screen.getAllByRole('dialog').find((d) => d.hasAttribute('open')) as HTMLElement;
const cell = (name: string, hole: number) => within(dialog()).getByLabelText(new RegExp(`^${name}, hole ${hole}, par \\d$`)) as HTMLInputElement;
const mount = (userId: string | null = 'coach-1', data: ChTourDeskData = desk()) =>
  render(
    <ClubhouseMarker {...{ role: "coach" as const }} userId={userId}>
      <HoleEntry open onClose={() => {}} data={data} round={1} />
    </ClubhouseMarker>,
  );
const drafts = () => Object.keys(localStorage).filter((k) => k.startsWith(CH_DRAFT_PREFIX));

describe('Enter holes · drafts (KB-3)', () => {
  it('keeps every keystroke, offers it back after the sheet is lost, and clears it once saved', async () => {
    const u = user();
    const first = mount();
    await u.type(cell('Ava Lindqvist', 1), '4');
    expect(drafts()).toHaveLength(1);
    expect(within(dialog()).getByText(/Draft kept on this device/)).toBeTruthy();
    first.unmount();

    mount();
    const offer = within(dialog()).getByRole('region', { name: 'Pick up where you left off?' });
    expect(offer.textContent).toContain('You typed holes for 1 player on this device');
    expect(offer.textContent).toContain('Nothing has been saved to the event yet.');
    await u.click(within(offer).getByRole('button', { name: 'Continue' }));
    expect(cell('Ava Lindqvist', 1).value).toBe('4');
    await u.click(within(dialog()).getByRole('button', { name: /^Save holes for 1 player/ }));
    await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => expect(drafts()).toHaveLength(0));
  });

  it('Start over drops the draft and leaves the grid empty', async () => {
    const u = user();
    const first = mount();
    await u.type(cell('Ava Lindqvist', 1), '4');
    first.unmount();
    mount();
    await u.click(within(dialog()).getByRole('button', { name: 'Start over' }));
    expect(drafts()).toHaveLength(0);
    expect(cell('Ava Lindqvist', 1).value).toBe('');
  });

  it('is never offered to another coach on the same device', async () => {
    const u = user();
    const first = mount('coach-1');
    await u.type(cell('Ava Lindqvist', 1), '4');
    first.unmount();
    mount('coach-2');
    expect(within(dialog()).queryByRole('region', { name: 'Pick up where you left off?' })).toBeNull();
  });

  it('a row whose card changed since the draft is set aside, and the grid says so', async () => {
    const u = user();
    const first = mount();
    await u.type(cell('Ava Lindqvist', 1), '4');
    first.unmount();
    // Another coach saved Ava's card meanwhile.
    const data = desk();
    const ava = ROSTER.find((p) => p.name === 'Ava Lindqvist')!;
    data.holes = { cards: [{ playerId: ava.id, roundNumber: 1, holes: [{ n: 1, strokes: 5 }] }] } as unknown as ChTourDeskData['holes'];
    mount('coach-1', data);
    expect(within(dialog()).queryByRole('region', { name: 'Pick up where you left off?' })).toBeNull();
    expect(within(dialog()).getByRole('status').textContent).toBe('Holes for 1 player changed since your draft, so those were set aside.');
    expect(drafts()).toHaveLength(0);
  });
});
