import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** RD-004 Team rounds: which `ui/Swap`s the page draws and what each is keyed on (the motion table's two settles). */
vi.mock('../ui/Swap', () => ({
  Swap: ({ swapKey, kind, children }: { swapKey: string | number; kind?: string; children: React.ReactNode }) => (
    <div data-swap={String(swapKey)} data-kind={kind ?? 'settle'}>
      {children}
    </div>
  ),
}));
vi.mock('../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('../lib/use-phone', () => ({ useChPhone: () => false }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => '/golf/dashboard/rounds' }));

import './dialog-polyfill';
import { previewTeamRounds } from '../preview/fixtures-team-rounds';
import { TeamRounds } from '../screens/rounds/TeamRounds';

const data = previewTeamRounds(undefined);
const swap = (sel: string) => document.querySelector<HTMLElement>(sel);

beforeEach(() => {
  sessionStorage.clear();
});
afterEach(cleanup);

describe('Team rounds swaps', () => {
  it('the tab swap sits below the tools, keyed on the tab; the player swap wraps the boards, never the masthead or its tools', () => {
    render(<TeamRounds data={data} teamId="t1" initial={{ player: data.players[0]!.id }} />);
    const tools = document.querySelector('.ch-trb-tools')!;
    expect(tools.closest('[data-swap]')).toBeNull();
    // The masthead keeps its place and its focus: the figures change in it, nothing around them is redrawn.
    expect(document.querySelector('.ch-rf')!.closest('[data-swap]')).toBeNull();
    expect(document.querySelector('.ch-rf')!.textContent).toContain(data.players[0]!.name);
    const outer = swap('.ch-trb-main > [data-swap]')!;
    expect(outer.dataset.swap).toBe(data.players[0]!.id);
    expect(outer.dataset.kind).toBe('settle');
    const inner = outer.querySelector<HTMLElement>('[data-swap]')!;
    expect(inner.dataset.swap).toBe('events');
    expect(inner.dataset.kind).toBe('settle');
    expect(inner.querySelector('.ch-trl-book')).not.toBeNull();
  });

  it('a tab change re-keys the inner swap only; a pick re-keys the player swap only', () => {
    render(<TeamRounds data={data} teamId="t1" />);
    expect(swap('.ch-trb-main > [data-swap]')!.dataset.swap).toBe('all');
    act(() => screen.getByRole('radio', { name: 'Practice' }).click());
    expect(swap('.ch-trb-main > [data-swap]')!.dataset.swap).toBe('all');
    expect(swap('.ch-trb-main > [data-swap] [data-swap]')!.dataset.swap).toBe('practice');
    const select = screen.getByLabelText('Show rounds for') as HTMLSelectElement;
    act(() => {
      fireEvent.change(select, { target: { value: data.players[0]!.id } });
    });
    const picked = swap('.ch-trb-main > [data-swap]')!.dataset.swap;
    expect(picked).not.toBe('all');
    expect(picked).toBe(data.players[0]!.id);
    expect(swap('.ch-trb-main > [data-swap] [data-swap]')!.dataset.swap).toBe('practice');
  });
});
