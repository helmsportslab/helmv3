import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }));

import { isSharedDemoAccount } from '@/lib/demo/shared-demo-account';

describe('isSharedDemoAccount', () => {
  beforeEach(() => {
    vi.stubEnv('DEMO_COACH_EMAIL', 'golf-demo@example.test');
    vi.stubEnv('DEMO_BASEBALL_COACH_EMAIL', '');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('matches the golf demo coach address, case and spacing aside', () => {
    expect(isSharedDemoAccount({ id: 'u', email: ' Golf-Demo@Example.test ' })).toBe(true);
  });

  it('matches the baseball demo coach: the env override, else the seed address', () => {
    expect(isSharedDemoAccount({ id: 'u', email: 'demo-coach@baseballhelmdemo.com' })).toBe(true);
    vi.stubEnv('DEMO_BASEBALL_COACH_EMAIL', 'bb-demo@example.test');
    expect(isSharedDemoAccount({ id: 'u', email: 'bb-demo@example.test' })).toBe(true);
    expect(isSharedDemoAccount({ id: 'u', email: 'demo-coach@baseballhelmdemo.com' })).toBe(false);
  });

  it('matches an account stamped user_metadata.is_demo by a gate', () => {
    expect(isSharedDemoAccount({ id: 'u', email: 'x@example.test', user_metadata: { is_demo: true } })).toBe(true);
  });

  it('keeps matching the demo address when is_demo was cleared', () => {
    expect(isSharedDemoAccount({ id: 'u', email: 'golf-demo@example.test', user_metadata: { is_demo: false } })).toBe(true);
  });

  it('is false for a real account, and when the golf demo is unconfigured', () => {
    expect(isSharedDemoAccount({ id: 'u', email: 'coach@example.test', user_metadata: {} })).toBe(false);
    vi.stubEnv('DEMO_COACH_EMAIL', '');
    expect(isSharedDemoAccount({ id: 'u', email: 'golf-demo@example.test' })).toBe(false);
    expect(isSharedDemoAccount({ id: 'u', email: null })).toBe(false);
  });
});
