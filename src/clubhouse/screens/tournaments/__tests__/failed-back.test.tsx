import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const push = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh: vi.fn(), replace: vi.fn() }), usePathname: () => '/golf/dashboard/tournaments' }));

import { PhoneChromeProvider, usePhoneChromeState } from '../../../shell/phone-chrome';
import { TourLoading } from '../parts';
import { TourNotice } from '../TourNotice';

afterEach(cleanup);

function Bar() {
  const { setSlot } = usePhoneChromeState();
  return <div data-testid="bar" ref={setSlot} />;
}
const draw = (title: string, phone = true) =>
  render(
    <PhoneChromeProvider>
      <Bar />
      <TourNotice kind="failed" title={title} phone={phone} />
    </PhoneChromeProvider>,
  );

/** I-13: a page that failed to load on a phone had no top bar, so no name and no way back. */
describe('a Tournaments page that didn’t load', () => {
  it('on a phone keeps its bar, with Back to Tournaments from an event’s pages', () => {
    draw('Lineup');
    fireEvent.click(screen.getByRole('button', { name: /Tournaments/ }));
    expect(push).toHaveBeenCalledWith('/golf/dashboard/tournaments');
    expect(screen.getByTestId('bar').textContent).toContain('Tournaments');
  });

  it('has nothing to go back to on Events, Compare and History', () => {
    draw('Tournaments');
    expect(screen.getByTestId('bar').textContent).toContain('Tournaments');
    expect(screen.queryByRole('button', { name: /Back|^Tournaments$/ })).toBeNull();
  });

  it('on a desk keeps the way back over the head', () => {
    draw('Lineup', false);
    expect(screen.getByRole('link', { name: 'Tournaments' })).toHaveAttribute('href', '/golf/dashboard/tournaments');
  });
});

/** The bar changed as the page landed: it showed the season's own bar, with no way back, while an event's page was read. */
describe('a Tournaments page still loading on a phone', () => {
  const load = (view: 'live' | 'links' | 'home', title: string) =>
    render(
      <PhoneChromeProvider>
        <Bar />
        <TourLoading view={view} phone title={title}>
          <i />
        </TourLoading>
      </PhoneChromeProvider>,
    );

  it('has Back in its bar already, and Events has none', () => {
    load('links', 'Link rounds');
    fireEvent.click(screen.getByRole('button', { name: /Tournaments/ }));
    expect(push).toHaveBeenCalledWith('/golf/dashboard/tournaments');
    cleanup();
    load('home', 'Tournaments');
    expect(screen.queryByRole('button', { name: /Back|^Tournaments$/ })).toBeNull();
  });
});
