// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { SaveFailed } from '../SaveFailed';
import { ScorePlate } from '../ScorePlate';

afterEach(cleanup);

describe('ScorePlate', () => {
  it.each([
    [-3, '−3', 'under-2'],
    [-2, '−2', 'under-2'],
    [-1, '−1', 'under-1'],
    [0, 'E', 'level'],
    [1, '+1', 'over-1'],
    [2, '+2', 'over-1'],
    [3, '+3', 'over-3'],
    [null, '–', 'none'],
  ])('%s prints %s on the %s plate', (toPar, text, plate) => {
    const { container } = render(<ScorePlate toPar={toPar} text={text} label="Round 1" />);
    const el = container.querySelector('.ch-rf-plate')!;
    expect(Array.from(el.classList).filter((c) => c.startsWith('is-'))).toEqual([`is-${plate}`]);
    expect(screen.getByText(text)).toBeTruthy();
    expect(el.querySelector('.ch-sr-only')?.textContent).toBe('Round 1');
  });
});

describe('SaveFailed', () => {
  it('is announced, carries its code, and has no button of its own', () => {
    render(<SaveFailed failure={{ title: 'Hole 7 wasn’t saved', body: 'The scorecard hasn’t changed.', code: 'CH-11200' }} />);
    const strip = screen.getByRole('alert');
    expect(strip.textContent).toContain('Hole 7 wasn’t saved');
    expect(strip.dataset.chCode).toBe('CH-11200');
    expect(strip.querySelector('button, a')).toBeNull();
  });
  it('draws nothing without a failure', () => {
    const { container } = render(<SaveFailed failure={null} />);
    expect(container.innerHTML).toBe('');
  });
});
