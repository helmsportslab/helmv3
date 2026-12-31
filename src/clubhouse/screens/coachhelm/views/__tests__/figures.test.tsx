import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({ default: ({ children, ...a }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => <a data-soft="" {...a}>{children}</a> }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/golf/dashboard/coachhelm' }));

import { PREVIEW_STANDING } from '../../../../preview/fixtures-coachhelm-views';
import { ToastProvider } from '../../../../ui/Toast';
import { Figures, minusesIn } from '../Figures';
import { Standing } from '../Standing';

describe('Figures', () => {
  it('a loss takes the true minus; a hyphen inside a word, a range and a date stay', () => {
    expect(minusesIn('-0.20 per shot')).toBe('−0.20 per shot');
    expect(minusesIn('per par-3 tee shot: -0.20 per shot')).toBe('per par-3 tee shot: −0.20 per shot');
    expect(minusesIn('3-putts, 2026-10-05, 5-10 ft')).toBe('3-putts, 2026-10-05, 5-10 ft');
  });
  it('a range keeps its unit on its line, and the words read the same', () => {
    const { container } = render(<Figures text="125–175 yd approaches finish 43 ft away" />);
    expect(container.textContent).toBe('125–175 yd approaches finish 43 ft away');
    expect(container.querySelector('.ch-hv-fig')?.textContent).toBe('125–175 yd');
    expect(render(<Figures text="1.5-2.5 ft, won 40-38, 555-123-4567" />).container.textContent).toBe('1.5–2.5 ft, won 40-38, 555-123-4567');
    // The Monday brief's titles come as the engine wrote them.
    expect(render(<Figures text="50-125 yd approaches, 2026-10-05" />).container.textContent).toBe('50–125 yd approaches, 2026-10-05');
  });
});

it('CTL-P013-295 a read behind a strokes row opens inside the app, not with a whole page load', () => {
  render(
    <ToastProvider>
      <Standing load={{ status: 'ready', data: PREVIEW_STANDING }} />
    </ToastProvider>,
  );
  const links = [...document.querySelectorAll('[data-ctl="CTL-P013-295"]')];
  expect(links.length).toBeGreaterThan(0);
  expect(links.every((a) => a.hasAttribute('data-soft'))).toBe(true);
});
