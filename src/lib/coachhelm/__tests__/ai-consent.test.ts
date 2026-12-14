import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { AI_CONSENT_METADATA_KEY, AI_CONSENT_VERSION, aiConsentOf, aiConsentPatch, aiConsentState, hasAiConsent } from '../ai-consent';
import { readCoachHelmAiConsent } from '../ai-consent-server';

/** CoachHelm's consent record in the account's metadata (App Store 5.1.2(i)): only a current grant is a yes. */

const at = '2026-12-13T12:00:00.000Z';
const meta = (record: unknown) => ({ [AI_CONSENT_METADATA_KEY]: record, is_demo: false });

describe('the consent record', () => {
  it('a current grant is a yes', () => {
    expect(hasAiConsent(meta({ status: 'granted', at, version: AI_CONSENT_VERSION }))).toBe(true);
    expect(aiConsentState(meta({ status: 'granted', at, version: AI_CONSENT_VERSION }))).toBe('granted');
  });

  it('none, Not now, a grant under an older disclosure, or a malformed record is a no', () => {
    for (const metadata of [undefined, null, {}, meta(null), meta('granted'), meta({ status: 'declined', at, version: 1 }), meta({ status: 'granted', at, version: AI_CONSENT_VERSION - 1 }), meta({ status: 'granted', version: 1 }), meta({ status: 'granted', at, version: 'one' })]) {
      expect(hasAiConsent(metadata)).toBe(false);
    }
  });

  it('the client starts from granted, declined or never asked; an outdated grant is never asked', () => {
    expect(aiConsentState(meta({ status: 'declined', at, version: 1 }))).toBe('declined');
    expect(aiConsentState(meta({ status: 'granted', at, version: AI_CONSENT_VERSION - 1 }))).toBeNull();
    expect(aiConsentState({})).toBeNull();
    expect(aiConsentOf(meta({ status: 'granted', at, version: 1 }))).toEqual({ status: 'granted', at, version: 1 });
  });

  it('the patch for auth.updateUser stamps the choice with the time and the disclosure version, under one key', () => {
    expect(aiConsentPatch('granted', new Date(at))).toEqual({ [AI_CONSENT_METADATA_KEY]: { status: 'granted', at, version: AI_CONSENT_VERSION } });
    expect(hasAiConsent(aiConsentPatch('granted'))).toBe(true);
    expect(hasAiConsent(aiConsentPatch('declined'))).toBe(false);
  });
});

describe('readCoachHelmAiConsent', () => {
  const sb = (getUser: () => Promise<unknown>) => ({ auth: { getUser } }) as never;

  it('reads the grant from the auth server’s answer', async () => {
    expect(await readCoachHelmAiConsent(sb(async () => ({ data: { user: { user_metadata: aiConsentPatch('granted') } }, error: null })))).toBe(true);
    expect(await readCoachHelmAiConsent(sb(async () => ({ data: { user: { user_metadata: {} } }, error: null })))).toBe(false);
  });

  it('fails closed: no session, an auth error, or a throw is a no', async () => {
    expect(await readCoachHelmAiConsent(sb(async () => ({ data: { user: null }, error: null })))).toBe(false);
    expect(await readCoachHelmAiConsent(sb(async () => ({ data: { user: { user_metadata: aiConsentPatch('granted') } }, error: { message: 'jwt expired' } })))).toBe(false);
    expect(
      await readCoachHelmAiConsent(
        sb(async () => {
          throw new Error('down');
        }),
      ),
    ).toBe(false);
  });
});
