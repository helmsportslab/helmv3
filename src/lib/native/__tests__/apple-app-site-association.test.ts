import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The universal links file (public/.well-known/apple-app-site-association). The iOS app is GolfHelm only
 * (ios/appstore/SUBMISSION.md §12), so only /golf/* addresses open in it; /baseball/* left on 2026-12-16 (App Store
 * readiness): a BaseballHelm link opened into an app that has no BaseballHelm. The live demo is left out since 2026-12-22:
 * the app never shows its door, so a coach with the app who tapped the link in an email landed on sign in.
 */
const aasa = JSON.parse(readFileSync(join(process.cwd(), 'public/.well-known/apple-app-site-association'), 'utf8')) as {
  applinks: { details: Array<{ appIDs: string[]; components: Array<{ '/': string; exclude?: boolean }> }> };
  webcredentials: { apps: string[] };
};
const APP_ID = 'MK49MSX29G.com.helmsportslabs.golfhelm';
const components = aasa.applinks.details.flatMap((d) => d.components);

describe('apple-app-site-association', () => {
  it('sends only GolfHelm addresses into the app', () => {
    expect(aasa.applinks.details.map((d) => d.appIDs)).toEqual([[APP_ID]]);
    expect(components.filter((c) => !c.exclude).map((c) => c['/'])).toEqual(['/golf/*']);
  });

  it('opens the live demo in the browser', () => {
    expect(components.filter((c) => c.exclude).map((c) => c['/'])).toEqual(['/golf/demo', '/golf/demo/*']);
    // iOS takes the first one that fits, so what is left out has to come before /golf/*.
    expect(components.findIndex((c) => c['/'] === '/golf/*')).toBe(components.length - 1);
  });

  it('keeps the password autofill association', () => {
    expect(aasa.webcredentials.apps).toEqual([APP_ID]);
  });
});
