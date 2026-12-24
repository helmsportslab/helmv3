// @vitest-environment jsdom
import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../SceneMount', () => ({ SceneMount: () => <div data-testid="scene" /> }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn(), back: vi.fn() }) }));

import { GateError } from '../GateError';
import { WelcomeStage } from '../WelcomeStage';

const gate = () => document.querySelector('.ch-au-form[role="alert"]') as HTMLElement;
const props = { kind: 'unknown' as const, isRetrying: false, retryCount: 0, onRetry: () => {}, homePath: '/golf', route: '/golf/welcome' };

// GateError fetches its room when a page has failed. The first fetch compiles it, which takes over a second on a busy
// machine and has nothing to do with where the gate is drawn, so it is loaded before the first test.
beforeAll(async () => {
  await import('../GateErrorRoom');
}, 30_000);
beforeEach(() => {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
    onchange: null,
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('a crash under the welcome (the stage is the segment layout, so it stays mounted)', () => {
  it('draws the gate on the body, clear of the stage and its welcome phase', async () => {
    const { container } = render(
      <WelcomeStage>
        <GateError {...props} />
      </WelcomeStage>,
    );
    await waitFor(() => expect(gate()).not.toBeNull());
    const alert = gate();
    expect(container.contains(alert)).toBe(false);
    expect(alert.closest('.ch-au--welcome')).toBeNull();
    expect(document.body.contains(alert)).toBe(true);
  });

  it('elsewhere, draws the gate where the boundary is', async () => {
    const { container } = render(<GateError {...props} />);
    await waitFor(() => expect(gate()).not.toBeNull());
    expect(container.contains(gate())).toBe(true);
  });
});
