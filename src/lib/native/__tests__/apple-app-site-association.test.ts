import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { NATIVE_ACCOUNT_CREATION_PREFIXES, NATIVE_LEAD_FORM_PREFIXES, isNativeWebOnlyRoute } from '../account-creation-routes';

/**
 * The universal links file (public/.well-known/apple-app-site-association). The iOS app is GolfHelm only
 * (ios/appstore/SUBMISSION.md §12), so only /golf/* addresses open in it; /baseball/* left on 2026-12-16 (App Store
 * readiness): a BaseballHelm link opened into an app that has no BaseballHelm.
 *
 * Sign-up, join, staff invite and demo links stay in Safari (login-02, and the demo since 2026-12-22): the app never shows
 * those pages, so a player who tapped the coach's join link, or a coach who tapped the demo in an email, landed on sign in.
 */
type LinkRule = { '/': string; exclude?: boolean };
const aasa = JSON.parse(readFileSync(join(process.cwd(), 'public/.well-known/apple-app-site-association'), 'utf8')) as {
  applinks: { details: Array<{ appIDs: string[]; components: LinkRule[] }> };
  webcredentials: { apps: string[] };
};
const APP_ID = 'MK49MSX29G.com.helmsportslabs.golfhelm';

describe('apple-app-site-association', () => {
  const [{ appIDs, components }] = aasa.applinks.details as [{ appIDs: string[]; components: LinkRule[] }];

  /** How iOS reads the list: the first rule that fits the path decides; `*` fits anything. */
  const opensInApp = (path: string) => {
    const rule = components.find((c) => (c['/'].endsWith('*') ? path.startsWith(c['/'].slice(0, -1)) : path === c['/']));
    return Boolean(rule) && !rule?.exclude;
  };

  it('sends only GolfHelm addresses into the app', () => {
    expect(aasa.applinks.details).toHaveLength(1);
    expect(appIDs).toEqual([APP_ID]);
    expect(components.filter((c) => !c.exclude)).toEqual([{ '/': '/golf/*' }]);
    expect(components.at(-1)).toEqual({ '/': '/golf/*' });
  });

  it.each(['/golf/join', '/golf/join/ABC123', '/golf/signup', '/golf/staff/join/abc', '/golf/demo', '/golf/demo/any'])('%s opens in Safari', (path) => {
    expect(isNativeWebOnlyRoute(path)).toBe(true);
    expect(opensInApp(path)).toBe(false);
  });

  it.each(['/golf/login', '/golf/reset-password', '/golf/dashboard/messages', '/golf/demos', '/golf/joined'])('%s still opens in the app', (path) => {
    expect(opensInApp(path)).toBe(true);
  });

  it('leaves out every golf page the app never shows, and nothing else', () => {
    const webOnly = [...NATIVE_ACCOUNT_CREATION_PREFIXES, ...NATIVE_LEAD_FORM_PREFIXES].filter((prefix) => prefix.startsWith('/golf/'));
    const excluded = components.filter((c) => c.exclude).map((c) => c['/']);
    expect(excluded.sort()).toEqual(webOnly.flatMap((prefix) => [prefix, `${prefix}/*`]).sort());
  });

  it('keeps the password autofill association', () => {
    expect(aasa.webcredentials.apps).toEqual([APP_ID]);
  });
});
