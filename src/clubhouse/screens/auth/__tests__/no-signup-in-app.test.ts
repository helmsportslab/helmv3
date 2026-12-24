import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The iOS app never offers account creation (owner, 2026-12-14: "They do not
 * sign up on the app and never will"; App Review refused it before). Every
 * front-door link into sign-up or a team-code join is web only: it, or the
 * element wrapping it, carries `data-ch-web-only`, which auth.css hides under
 * `html[data-ch-native]` from the first frame. The proxy refuses the pages
 * themselves (src/lib/native/__tests__/account-creation-routes.test.ts).
 */
const dir = join(process.cwd(), 'src/clubhouse/screens/auth');
const source = (file: string) => readFileSync(join(dir, file), 'utf8');

/** The text from the nearest opening tag before `marker` that carries data-ch-web-only, if within `reach` chars. */
function webOnlyAround(text: string, marker: string, reach = 400): boolean {
  const at = text.indexOf(marker);
  expect(at, `${marker} is still in the source`).toBeGreaterThan(-1);
  const before = text.slice(Math.max(0, at - reach), at + 200);
  return /data-ch-web-only=""/.test(before);
}

describe('no sign-up from inside the app', () => {
  it.each([
    ['SignIn.tsx', 'CTL-P015-028', 'New here? Create an account'],
    ['SignIn.tsx', 'CTL-P015-093', 'Have a team code?'],
    ['CoachPending.tsx', 'CTL-P015-001', 'Sign up with your team code'],
  ])('%s %s (%s) is web only', (file, ctl) => {
    expect(webOnlyAround(source(file), `data-ctl="${ctl}"`)).toBe(true);
  });

  it('the team-code link is also left out of the app render, not just hidden', () => {
    const text = source('SignIn.tsx');
    const at = text.indexOf('data-ctl="CTL-P015-093"');
    expect(text.slice(Math.max(0, at - 300), at)).toMatch(/\{!native && \(\s*<Link\s*$/);
  });

  it.each(['CTL-P015-080', 'CTL-P015-082'])("onboarding’s Enter a team code (%s) is web only, and left out of the app render", (ctl) => {
    const text = readFileSync(join(process.cwd(), 'src/clubhouse/screens/onboard/Steps.tsx'), 'utf8');
    const at = text.indexOf(`data-ctl="${ctl}"`);
    expect(at).toBeGreaterThan(-1);
    const line = text.slice(at, text.indexOf('\n', at));
    expect(line).toMatch(/'data-ch-web-only': ''/);
    expect(text.slice(Math.max(0, at - 120), at)).toMatch(/\{!native && \(\s*<Button\s*$/);
  });

  it('words drawn only for the app are hidden everywhere else from the first frame', () => {
    const css = readFileSync(join(process.cwd(), 'src/clubhouse/styles/auth.css'), 'utf8');
    expect(css).toMatch(/html:not\(\[data-ch-native\]\) \.ch-au \[data-ch-app-only\] \{\s*display: none;/);
  });

  it('the demo refusal never asks anyone to sign up', () => {
    const text = readFileSync(join(process.cwd(), 'src/lib/demo/golf-read-only.ts'), 'utf8');
    expect(text).not.toMatch(/sign up for/i);
  });
});
