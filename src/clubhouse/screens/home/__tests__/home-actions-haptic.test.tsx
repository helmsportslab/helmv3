/**
 * Tab scout, Home (2026-12-03): Message team fired a light tap, where P002 21703 says it fires none (only primary buttons
 * tap). New event, the primary key beside it, keeps its light tap (21702).
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const haptic = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), prefetch: vi.fn(), refresh: vi.fn() }), usePathname: () => '/golf/dashboard' }));
vi.mock('../../../lib/haptics', () => ({ haptic: (...a: unknown[]) => haptic(...a) }));
vi.mock('../../../lib/track', () => ({ chTrail: vi.fn() }));

import { HomeActions } from '../HomeActions';

beforeEach(() => haptic.mockReset());

describe('Home’s two actions and the haptic grammar (21703)', () => {
  for (const phone of [true, false]) {
    it(`${phone ? 'phone' : 'desk'}: Message team and New event are links: both silent (Article XX)`, () => {
      render(<HomeActions teamChatId="c1" phone={phone} />);
      const message = screen.getByRole('link', { name: 'Message team' });
      message.addEventListener('click', (e) => e.preventDefault());
      fireEvent.click(message);
      expect(haptic).not.toHaveBeenCalled();
      const create = screen.getByRole('link', { name: /New event/ });
      create.addEventListener('click', (e) => e.preventDefault());
      fireEvent.click(create);
      expect(haptic).not.toHaveBeenCalled();
    });
  }
});
