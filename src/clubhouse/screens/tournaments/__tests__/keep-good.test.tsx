import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }) }));

import { KeepGood } from '../keep-good';
import { TourHead } from '../parts';

afterEach(cleanup);

function Page({ total }: { total: number }) {
  const [typed, setTyped] = useState('');
  return (
    <>
      <TourHead id="t" phone={false} eyebrow="E" title="Round 1" />
      <p>Total {total}</p>
      <input aria-label="Score" value={typed} onChange={(e) => setTyped(e.target.value)} />
    </>
  );
}
const at = (id: string, page: React.ReactNode, failed = false) => (
  <KeepGood id={id} failed={failed}>
    {page}
  </KeepGood>
);

describe('KeepGood', () => {
  it('CH-16298: a re-read that fails keeps the page and what was typed, says so, and clears on the next good read', () => {
    const { container, rerender } = render(at('live|1', <Page total={288} />));
    fireEvent.change(screen.getByLabelText('Score'), { target: { value: '74' } });
    expect(container.querySelector('[data-ch-code="CH-16298"]')).toBeNull();
    rerender(at('live|1', <p>Tournaments didn’t load</p>, true));
    expect(screen.getByText('Total 288')).toBeTruthy();
    expect(screen.getByLabelText('Score')).toHaveValue('74');
    expect(container.querySelector('[data-ch-code="CH-16298"]')!.textContent).toContain('This page may be out of date');
    rerender(at('live|1', <Page total={290} />));
    expect(screen.getByText('Total 290')).toBeTruthy();
    expect(screen.getByLabelText('Score')).toHaveValue('74');
    expect(container.querySelector('[data-ch-code="CH-16298"]')).toBeNull();
  });

  it('a first load that fails, and another round that fails, are the failed page', () => {
    const { rerender } = render(at('live|1', <p>Didn’t load</p>, true));
    expect(screen.getByText('Didn’t load')).toBeTruthy();
    rerender(at('live|1', <Page total={288} />));
    rerender(at('live|2', <p>Didn’t load</p>, true));
    expect(screen.queryByText('Total 288')).toBeNull();
  });
});
