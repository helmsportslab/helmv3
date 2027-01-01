import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { HoleDrawing } from '../screens/rounds/HoleDrawing';

afterEach(cleanup);

describe('the penalties on a hole’s drawing', () => {
  const marks = (tos: number[]) => {
    const { container } = render(<HoleDrawing look="card" fairway shots={[{ key: 'tee', from: 0, to: 0.5 }, ...tos.map((to, i) => ({ key: i, from: to, to, penalty: true }))]} />);
    return [...container.querySelectorAll('.ch-rzh__penalty')].map((x) => x.textContent);
  };

  it('counts two from one spot in one mark, so neither is hidden', () => {
    expect(marks([0.5, 0.5])).toEqual(['+2']);
  });

  it('marks two spots apart', () => {
    expect(marks([0.2, 0.5])).toEqual(['+1', '+1']);
  });
});
