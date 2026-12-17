import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The universal links file (public/.well-known/apple-app-site-association). The iOS app is GolfHelm only
 * (ios/appstore/SUBMISSION.md §12), so only /golf/* addresses open in it; /baseball/* left on 2026-12-16 (App Store
 * readiness): a BaseballHelm link opened into an app that has no BaseballHelm.
 */
const aasa = JSON.parse(readFileSync(join(process.cwd(), 'public/.well-known/apple-app-site-association'), 'utf8')) as {
  applinks: { details: Array<{ appIDs: string[]; components: Array<Record<string, string>> }> };
  webcredentials: { apps: string[] };
};
const APP_ID = 'MK49MSX29G.com.helmsportslabs.golfhelm';

describe('apple-app-site-association', () => {
  it('sends only GolfHelm addresses into the app', () => {
    expect(aasa.applinks.details).toEqual([{ appIDs: [APP_ID], components: [{ '/': '/golf/*' }] }]);
  });

  it('keeps the password autofill association', () => {
    expect(aasa.webcredentials.apps).toEqual([APP_ID]);
  });
});
