// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { STUDIO_SPECIMENS } from '../../../../../preview/fixtures-chat-studio';
import { Studio, type StudioAsk } from '..';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }));
afterEach(cleanup);

const matrix = STUDIO_SPECIMENS.find((s) => s.id === 'distance_matrix')!;

describe('a tapped cell of the strokes-to-finish table asks about its own shots', () => {
  it('names the start, the lie, the figure, its shots and the window', () => {
    const asks: StudioAsk[] = [];
    const { getAllByText } = render(<Studio part={matrix.part} size="full" read="r7" onAsk={(a) => asks.push(a)} />);
    // The rough cell of the 125–150 band: 3.90 over 10 shots.
    fireEvent.click(getAllByText('3.90')[0]!.closest('button')!);
    expect(asks).toHaveLength(1);
    expect(asks[0]!.words).toBe('Ask about this: the approach shots from >125–150 yards in the rough, 3.90 over 10 shots, last 10 rounds. Which shots were they?');
    expect(asks[0]!.key).toMatch(/^cell:.+:rough$/);
    expect(asks[0]!.read).toBe('r7');
  });

  it('names the green hits for the finish column and the short game by its own words', () => {
    const asks: StudioAsk[] = [];
    const { getAllByText } = render(<Studio part={matrix.part} size="full" read="r7" onAsk={(a) => asks.push(a)} />);
    fireEvent.click(getAllByText('25.1 ft')[0]!.closest('button')!);
    fireEvent.click(getAllByText('2.40')[0]!.closest('button')!);
    expect(asks[0]!.words).toBe('Ask about this: the approach shots from >125–150 yards that finished on the green, 25.1 ft over 18 finishes, last 10 rounds. Which shots were they?');
    expect(asks[1]!.words).toBe('Ask about this: the chips and pitches from 0–10 yards from the rough, 2.40 over 6 shots, last 10 rounds. Which shots were they?');
  });

  it('a cell with no figure is not a button, and a part with no way to ask has none at all', () => {
    const { container, unmount } = render(<Studio part={matrix.part} size="full" read="r7" onAsk={() => undefined} />);
    // Four starts of three lies and a finish, three short-game cells: eighteen figures, and the one cell with no shots is not among them.
    expect(container.querySelectorAll('.ch-aks-mx__cell button')).toHaveLength(18);
    unmount();
    const bare = render(<Studio part={matrix.part} size="full" read="r7" />);
    expect(bare.container.querySelectorAll('.ch-aks-mx__cell button')).toHaveLength(0);
  });
});
