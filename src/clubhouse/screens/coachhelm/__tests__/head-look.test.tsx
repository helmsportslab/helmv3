// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }));

import { Head } from '../parts';

afterEach(cleanup);

// The CoachHelm heading is shared with the Brief, Standing, Deep dive and Track record: the new look is asked for, never a default.
describe('Head', () => {
  it('keeps the look it had unless a view asks for Home’s', () => {
    render(<Head title="Standing" />);
    expect(screen.getByRole('banner').className).toBe('ch-hl-h');
  });

  it('look="home" adds Home’s head and changes nothing else', () => {
    render(
      <Head title="Your reads" tight look="home">
        21 rounds
      </Head>,
    );
    const head = screen.getByRole('banner');
    expect(head.className).toBe('ch-hl-h ch-head--home');
    expect(head.getAttribute('data-canopy-head')).toBe('tight');
    expect(screen.getByRole('heading', { level: 1, name: 'Your reads' }).id).toBe('ch-hl-title');
    expect(head.textContent).toContain('21 rounds');
  });
});
