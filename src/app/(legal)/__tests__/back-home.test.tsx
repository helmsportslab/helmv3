import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';

const native = vi.hoisted(() => ({ on: false }));
vi.mock('@/lib/utils/capacitor', async (original) => ({
  ...(await original<typeof import('@/lib/utils/capacitor')>()),
  isNativeApp: () => native.on,
}));
vi.mock('@/components/landing/SmoothScroll', () => ({ SmoothScroll: () => null }));

import TermsPage from '../terms/page';
import PrivacyPage from '../privacy/page';

const back = () => screen.getByRole('link', { name: /back to home/i }).getAttribute('href');

describe('Back to home on the legal pages', () => {
  afterEach(() => {
    cleanup();
    native.on = false;
  });

  it.each([
    ['Terms', TermsPage],
    ['Privacy', PrivacyPage],
  ])('%s goes to the front page on the web and to Home in the app', async (_name, Page) => {
    render(<Page />);
    expect(back()).toBe('/');
    cleanup();
    native.on = true;
    render(<Page />);
    await waitFor(() => expect(back()).toBe('/golf/dashboard'));
  });
});
