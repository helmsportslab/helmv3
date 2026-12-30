import fs from 'node:fs';
import path from 'node:path';
import { expect, type Page } from '@playwright/test';
import { golfCoachTest, golfPlayerTest } from './fixtures/golf-auth';
import { APP_STORE_SHOTS, REVIEW_ACCOUNTS, type AppStoreShot, type ShotRole } from './appstore/shots';

/**
 * The App Store picture set (ios/appstore/SUBMISSION.md §10). The list itself, its order and what each screen must show live in
 * ./appstore/shots.ts, which a unit test holds to the app.
 *
 *   GOLFHELM_PLAYER_EMAIL / _PASSWORD    the review player   (passwords are never in the repo: SUBMISSION.md §8)
 *   GOLFHELM_COACH_EMAIL / _PASSWORD     the review coach
 *   APPSTORE_ROUND_PATH                  the address of a round the review player has open, for picture 1
 *   APPSTORE_CHAT_PATH                   the address of a chat the review coach has had with CoachHelm, for picture 5
 *   PLAYWRIGHT_BASE_URL=https://helmsportslabs.com npx playwright test e2e/appstore-screenshots.spec.ts --project=chromium
 *
 * REVIEW TEAM ONLY: with any other account the picture is skipped before anyone signs in, because the store would show a real
 * person's name or score.
 *
 * READ ONLY: each picture goes to an address and waits. Nothing is pressed, filled in or sent. The two screens that only exist after
 * someone starts something (a round, a question) are made by hand first and handed over by address.
 *
 * STOPS ON THE WRONG SCREEN: a picture is taken only once the finished screen's own parts are on it, no part is still loading
 * and nothing is open on top. A missing one fails with the name of the part.
 *
 * SIZE: Apple's 6.9 inch picture is 1320 x 2868: 440 x 956 at three to one.
 */
const OUTPUT_DIR = path.join(process.cwd(), 'ios', 'appstore', 'screenshots');
const CONTENT_TIMEOUT_MS = 30_000;
/** Figures count in and photos fade in after the screen is there. */
const SETTLE_MS = 1_500;

const signedInAs = (role: ShotRole) =>
  role === 'coach' ? process.env.GOLFHELM_COACH_EMAIL : (process.env.GOLFHELM_PLAYER_EMAIL ?? process.env.E2E_GOLF_EMAIL);

/** Why this picture can't be taken now, or null. Read before the sign-in, so a wrong account is never used. */
function whyNot(shot: AppStoreShot): string | null {
  if (signedInAs(shot.role)?.trim().toLowerCase() !== REVIEW_ACCOUNTS[shot.role]) return `Set the sign-in of ${REVIEW_ACCOUNTS[shot.role]}: the pictures show the review team only.`;
  const hand = shot.pathFromEnv;
  if (hand && !process.env[hand.name]?.startsWith(hand.startsWith)) return `Set ${hand.name} (${hand.startsWith}…). ${hand.make}`;
  return null;
}

async function open(page: Page, shot: AppStoreShot): Promise<void> {
  if (shot.dark) await page.emulateMedia({ colorScheme: 'dark' });
  if (shot.list) {
    await page.goto(shot.list.path);
    const first = page.locator(shot.list.link).first();
    await expect(first, `${shot.title}: nothing to open on ${shot.list.path}`).toBeVisible({ timeout: CONTENT_TIMEOUT_MS });
    const href = await first.getAttribute('href');
    expect(href, `${shot.title}: the first row has no address`).toMatch(/^\/golf\/dashboard\//);
    await page.goto(href!);
    return;
  }
  await page.goto(shot.path ?? process.env[shot.pathFromEnv!.name]!);
}

async function take(page: Page, shot: AppStoreShot): Promise<void> {
  await open(page, shot);
  for (const marker of shot.markers) await expect(page.locator(marker.selector).first(), `${shot.title}: this is not the screen it should be`).toBeVisible({ timeout: CONTENT_TIMEOUT_MS });
  await page.waitForTimeout(SETTLE_MS);
  await expect(page.locator('main[aria-busy="true"]'), `${shot.title}: still loading`).toHaveCount(0);
  await expect(page.locator('dialog[open], [role="dialog"]:visible'), `${shot.title}: something is open on top`).toHaveCount(0);
  expect(await page.locator('html.dark').count(), `${shot.title}: ${shot.dark ? 'not dark' : 'dark'}`).toBe(shot.dark ? 1 : 0);
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  await page.screenshot({ path: path.join(OUTPUT_DIR, shot.file), fullPage: false });
}

for (const [role, test] of [['player', golfPlayerTest], ['coach', golfCoachTest]] as const) {
  test.describe(`App Store pictures, ${role}`, () => {
    test.describe.configure({ timeout: 90_000 });
    test.use({ viewport: { width: 440, height: 956 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, colorScheme: 'light' });
    for (const shot of APP_STORE_SHOTS.filter((s) => s.role === role)) {
      const reason = whyNot(shot);
      if (reason) test.skip(`${shot.file}: ${shot.title} (${reason})`, () => {});
      else test(`${shot.file}: ${shot.title}`, async ({ page }) => take(page, shot));
    }
  });
}
