import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChTourDeskData } from '../types';
import { COURSE, ROSTER, event } from '../import/__tests__/fixtures';
import { expectDeclaredKeyboards, expectDigitPad, onTouchKeyboard } from '../../../ui/__tests__/keyboard-fields';
import '../../../__tests__/dialog-polyfill';

const save = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }) }));
vi.mock('@/app/golf/actions/tournaments-import', () => ({ importTournamentResults: save }));
vi.mock('../../../ui/Toast', async (orig) => ({ ...(await orig<typeof import('../../../ui/Toast')>()), useToast: () => vi.fn(), useDelayedToast: () => () => () => {} }));

const { HoleEntry } = await import('../HoleEntry');

// Layer 3 of the input-keyboards test method (2026-12-03): the hole-by-hole grid. Each cell opens the digit pad; Return
// moves one row down on the same hole by the grid's own handler, and the field's own Return never moves it a second time.
beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  save.mockReset();
});
afterEach(() => {
  act(() => vi.runOnlyPendingTimers());
  vi.useRealTimers();
  cleanup();
});
const user = () => userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

const desk = (): ChTourDeskData => ({ now: '2026-10-21T18:00:00Z', timezone: 'America/New_York', teamName: 'Demo University', event: event(), players: ROSTER, courses: { pin: COURSE }, holes: null, findings: [], story: null, review: null, travel: null, adviceGivers: [], previous: null, errors: {} });
const dialog = () => screen.getAllByRole('dialog').find((d) => d.hasAttribute('open')) as HTMLElement;
const cell = (name: string, hole: number) => within(dialog()).getByLabelText(new RegExp(`^${name}, hole ${hole}, par \\d$`)) as HTMLInputElement;
const grid = () => render(<HoleEntry open onClose={() => {}} data={desk()} round={1} />);

// These forms are typed on a phone: Return's labelled behaviour is a touch keyboard's (a desk's Enter is the browser's).
onTouchKeyboard();

describe('Enter holes · keyboards', () => {
  it('every cell opens the digit pad', () => {
    grid();
    const cells = Array.from(dialog().querySelectorAll<HTMLInputElement>('input[data-cell]'));
    expect(cells.length).toBe(5 * 18);
    expectDeclaredKeyboards(dialog());
    for (const el of cells) expectDigitPad(el);
  });

  it('typing the score a hole already has still moves on, so the next digit lands in the next hole', async () => {
    const u = user();
    grid();
    await u.click(cell('Eli Brandt', 1));
    await u.keyboard('45');
    await u.click(cell('Eli Brandt', 1));
    await u.keyboard('46');
    expect([cell('Eli Brandt', 1).value, cell('Eli Brandt', 2).value]).toEqual(['4', '6']);
    expect(document.activeElement).toBe(cell('Eli Brandt', 3));
  });

  it('Return moves exactly one row down on the same hole', async () => {
    const u = user();
    grid();
    await u.click(cell('Ava Lindqvist', 5));
    await u.keyboard('{Enter}');
    expect(document.activeElement).toBe(cell('Theo Marchetti', 5));
    await u.keyboard('{Enter}');
    expect(document.activeElement).toBe(cell('Sofia Alvarez', 5));
    await u.click(cell('Jonah Okafor', 18));
    await u.keyboard('{Enter}');
    expect(document.activeElement).toBe(cell('Eli Brandt', 18));
  });

  it('on the last row Return does what the key says: Next goes to the next hole', async () => {
    const u = user();
    grid();
    const last = cell('Eli Brandt', 5);
    await u.click(last);
    expect(last.getAttribute('enterkeyhint')).toBe('next');
    await u.keyboard('{Enter}');
    expect(document.activeElement).toBe(cell('Eli Brandt', 6));
  });

  it('the last cell reads Done and Return puts the keyboard away', async () => {
    const u = user();
    grid();
    const end = cell('Eli Brandt', 18);
    await u.click(end);
    expect(end.getAttribute('enterkeyhint')).toBe('done');
    await u.keyboard('{Enter}');
    expect(document.activeElement).not.toBe(end);
    expect(save).not.toHaveBeenCalled();
  });
});
