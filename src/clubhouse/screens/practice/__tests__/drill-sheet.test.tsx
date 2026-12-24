import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { playerDrill } from '../../../data/player-drill';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/golf/dashboard/practice', useSearchParams: () => new URLSearchParams() }));

import { SeeDrill, StopDrill } from '../DrillSheet';
import { NowStop } from '../PlayerPracticeHome';

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.removeAttribute('open'); };
});
afterEach(cleanup);

const CARD = {
  drillId: 'd1',
  name: 'Lag ladder',
  area: 'putting',
  minutes: 20,
  goal: 'Ten balls inside three feet',
  setup: 'Tees at 20, 30 and 40 feet',
  diagram: 'ladder',
  levels: { par: '6 of 10', birdie: '8 of 10', eagle: '10 of 10' },
  equipment: [{ item: 'Tees', qty: 6 }],
  scoring: [{ label: 'Inside three feet', points: 1 }],
  mediaUrl: 'https://video.example/lag',
};
const drill = playerDrill(CARD as never);

/** PRAC-C4: a player saw a drill's name and goal and nothing else their coach wrote. */
describe('the drill a player opens from their stop', () => {
  it('opens from the stop with the set-up, levels, what to bring, the scoring and the video', async () => {
    render(<StopDrill drill={drill} />);
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Lag ladder/ }));
    const sheet = within(await screen.findByRole('dialog', { name: 'Lag ladder' }));
    expect(sheet.getByText('Putting · 20 min')).toBeTruthy();
    expect(sheet.getByRole('img', { name: 'Set-up: ladder' })).toBeTruthy();
    expect(sheet.getByText('Tees at 20, 30 and 40 feet')).toBeTruthy();
    expect(sheet.getByText('Par 6 of 10 · Birdie 8 of 10 · Eagle 10 of 10')).toBeTruthy();
    expect(sheet.getByText('Tees (6)')).toBeTruthy();
    expect(sheet.getByText('Inside three feet: 1')).toBeTruthy();
    expect(sheet.getByRole('link', { name: 'Watch the video' }).getAttribute('href')).toBe('https://video.example/lag');
  });
  it('opens from the stop on now, under the drill’s name', async () => {
    const at = Date.parse('2026-12-03T19:00:00Z');
    render(<NowStop now={at} stop={{ time: '2:00', place: 'Green', line: '', startsAt: at, endsAt: at + 1_200_000, drill } as never} />);
    fireEvent.click(screen.getByRole('button', { name: 'See the drill' }));
    expect(await screen.findByRole('dialog', { name: 'Lag ladder' })).toBeTruthy();
  });
  it('a drill with only a name and a goal has nothing to open', () => {
    const bare = { name: 'Free chipping', goal: 'Loose hands' };
    const { container } = render(<StopDrill drill={bare} />);
    expect(container.textContent).toContain('Loose hands');
    render(<SeeDrill drill={bare} />);
    expect(screen.queryByRole('button')).toBeNull();
  });
});
