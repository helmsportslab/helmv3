// @vitest-environment node
import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

/** RND-C47: the server's page of New round is the setup itself, not the loading page, whose Date fills in once the device's day is known. */
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/golf/dashboard/rounds/new',
}));

import { ToastProvider } from '../../../../ui/Toast';
import { NewRound } from '../NewRound';

describe('New round is itself from the first paint (RND-C47)', () => {
  it('the server’s page holds Practice, Today and 18 holes, and is not the loading page', () => {
    const html = renderToString(
      <ToastProvider>
        <NewRound playerId="p1" qualifiers={[]} />
      </ToastProvider>,
    );
    expect(html).not.toContain('CH-11407');
    const on = [...html.matchAll(/<[^>]*role="radio"[^>]*aria-checked="true"[^>]*>(.*?)<\/button>/g)].map((m) => m[1]!.replace(/<[^>]+>/g, ''));
    expect(on.slice(0, 2)).toEqual(['Practice', '18 holes']);
    expect(html).toMatch(/<input[^>]*placeholder="Today"/);
  });
});
