// The school's rule refuses a save by changing no rows and giving no error, so
// these two saves must read the row back and never answer "saved" for nothing.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ changed: [] as Array<{ id: string }> }));

vi.mock('@/lib/baseball/with-baseball-action', () => ({
  withBaseballAction:
    (_name: string, _opts: unknown, fn: (ctx: unknown, ...a: unknown[]) => unknown) =>
    (...args: unknown[]) =>
      fn({ user: { id: 'user-1' }, targetTeamId: 'team-1', activeCoachId: 'coach-1' }, ...args),
  BaseballActionError: class BaseballActionError extends Error {},
}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(async () => {}), logServerException: vi.fn(async () => {}) }));

/** An update answers with no rows unless it asks to read them back, as the real client does. */
function table(name: string) {
  let readBack = false;
  let updating = false;
  const builder: Record<string, unknown> = {
    eq: () => builder,
    select: () => ((readBack = updating), builder),
    update: () => ((updating = true), builder),
    maybeSingle: async () => ({ data: name === 'baseball_coaches' ? { organization_id: 'org-1' } : null, error: null }),
    then: (resolve: (v: unknown) => unknown) => resolve({ data: readBack ? state.changed : null, error: null }),
  };
  return builder;
}
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn(async () => ({ from: table })) }));

import { updateOrganizationLogoUrl, updateOrganizationProfile } from '../program-settings';

beforeEach(() => {
  state.changed = [];
});

describe('saving the school when the rule refuses', () => {
  it('fails the profile save instead of reporting it saved', async () => {
    await expect(updateOrganizationProfile({ name: 'Example College' })).rejects.toThrow('Failed to update program profile.');
  });
  it('fails the logo save instead of reporting it saved', async () => {
    await expect(updateOrganizationLogoUrl('https://example.com/logo.png')).rejects.toThrow('Failed to update logo URL.');
  });
  it('still reports a save that changed the school', async () => {
    state.changed = [{ id: 'org-1' }];
    await expect(updateOrganizationProfile({ name: 'Example College' })).resolves.toEqual({ success: true });
    await expect(updateOrganizationLogoUrl('https://example.com/logo.png')).resolves.toEqual({ success: true });
  });
});
