import { expect, test } from '@playwright/test';

/**
 * The page's name, the search field and the keys share one row on a desk (every-page-16): the field used to float over the row's middle, and
 * a long name ran under it. No two of them may touch at any desk width.
 *   PLAYWRIGHT_BASE_URL=http://localhost:3100 npx playwright test e2e/clubhouse/desk-bar-fit.spec.ts --project=chromium
 * WebKit, because Helm's coaches run Safari (owner, browser testing).
 */
test.skip(!process.env.PLAYWRIGHT_BASE_URL?.includes('localhost'), 'The preview routes run against a local dev server');
test.use({ browserName: 'webkit' });

for (const width of [821, 920, 1024, 1180, 1280, 1440]) {
  test(`nothing in the bar touches at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/clubhouse-preview/recruiting', { waitUntil: 'networkidle' });
    const field = page.locator('.ch-topbar__find .ch-topbar__search');
    await field.waitFor();
    // A name longer than the space, as a team's can be.
    await page.locator('.ch-topbar__crumb b').evaluate((el) => {
      el.textContent = 'Lowcountry Intercollegiate Invitational, final round pairings';
    });
    const row = await page.evaluate(() => {
      const box = (s: string) => {
        const r = document.querySelector(s)!.getBoundingClientRect();
        return { left: r.left, right: r.right };
      };
      return { name: box('.ch-topbar__crumb b'), field: box('.ch-topbar__find'), keys: box('.ch-topbar__actions > :first-child > :first-child'), bar: box('.ch-topbar') };
    });
    expect(row.name.right, 'the name ends before the field').toBeLessThanOrEqual(row.field.left);
    expect(row.field.right, 'the field ends before the keys').toBeLessThanOrEqual(row.keys.left);
    // Still centred on the canvas, within a pixel's rounding.
    expect(Math.abs((row.field.left + row.field.right) / 2 - (row.bar.left + row.bar.right) / 2)).toBeLessThanOrEqual(1.5);
  });
}
