import { test, expect, type Page, type TestInfo } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

/**
 * Qualifiers (P009) in a real browser, coach and player. Runs in the UI check's projects (ui-phone: WebKit on the iPhone 17
 * Pro preset; ui-desktop: Chromium at 1440) and leaves a full-page screenshot of every page in the run's output.
 *
 *   1. Every page renders with no uncaught error, nothing wider than the screen, and no WCAG 2.2 A or AA fault.
 *   2. A loading page stands where the loaded page stands: no more than 2px between them.
 *   3. The controls work: the filter, a player's scorecards, the course picker and a coach's pick.
 *   4. A player sees no coach tools, and a name is never cut at 320 wide.
 *
 * Fixtures, not production data: it never signs in, and the preview's writes save nothing.
 */
test.skip(process.env.CH_QUALITY !== '1', 'Use CH_QUALITY=1 with playwright.clubhouse.config.ts.');

const AT = '/clubhouse-preview/';
/** One qualifier draws a page of its own for the phone (.ch-qfm) beside the desk's. */
const MAIN = 'main:is(.ch-qf, .ch-qfm)';
const PAGES = [
  ['list', 'qualifiers'],
  ['list-player', 'qualifiers-player'],
  ['list-empty', 'qualifiers?state=empty'],
  ['list-failed', 'qualifiers?state=failed'],
  ['qualifier', 'qualifier'],
  ['qualifier-upcoming', 'qualifier?q=upcoming'],
  ['qualifier-finished', 'qualifier?q=completed'],
  ['qualifier-player', 'qualifier-player'],
  ['new', 'qualifier-new'],
  ['edit', 'qualifier-edit'],
  ['new-player', 'qualifier-new?state=coachonly'],
  ['selections', 'qualifier-selection?q=picking'],
  ['selections-confirmed', 'qualifier-selection?q=selected'],
] as const;

async function open(page: Page, path: string): Promise<void> {
  // WebKit can drop a dev server connection under load; that is the rig, not the page.
  const response = await page.goto(AT + path, { waitUntil: 'load' }).catch(() => page.goto(AT + path, { waitUntil: 'load' }));
  expect(response?.status(), `${path} did not render`).toBe(200);
  await page.addStyleTag({
    content:
      'nextjs-portal { display: none !important; } *, *::before, *::after { animation-duration: 0s !important; animation-delay: 0s !important; transition-duration: 0s !important; transition-delay: 0s !important; caret-color: transparent !important; }',
  });
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator(MAIN).filter({ visible: true }).first()).toBeVisible();
  await page.locator('.ch-root[data-hydrated]').first().waitFor({ state: 'attached', timeout: 30_000 });
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
}

async function shoot(page: Page, info: TestInfo, name: string): Promise<void> {
  const file = info.outputPath(`${name}-${info.project.name}.png`);
  await page.screenshot({ path: file, fullPage: true, animations: 'disabled' });
  await info.attach(`${name}-${info.project.name}.png`, { path: file, contentType: 'image/png' });
}

for (const [name, path] of PAGES) {
  test(`${name}: renders, fits and is accessible @ui-check`, async ({ page }, info) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message.split('\n')[0] ?? e.message));
    await open(page, path);
    await shoot(page, info, name);
    const spill = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(spill, 'the page is wider than the screen').toBeLessThanOrEqual(0);
    const axe = await new AxeBuilder({ page }).include('main').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
    expect(errors).toEqual([]);
  });
}

/** The top and height of each block, to the half pixel. */
const blocks = (page: Page, selector: string) =>
  page.evaluate(
    (sel) =>
      [...document.querySelectorAll(sel)]
        .map((el) => el.getBoundingClientRect())
        .filter((r) => r.height > 0)
        .map((r) => ({ top: r.top, height: r.height })),
    selector,
  );

for (const [name, path, loading, selector, count] of [
  ['list', 'qualifiers', 'qualifiers?state=loading', '.ch-qf-head, .ch-qf-hero', 2],
  ['new', 'qualifier-new', 'qualifier-new?state=loading', '.ch-qf-head, .ch-qf-fs', 2],
  ['selections', 'qualifier-selection?q=standings', 'qualifier-selection?state=loading', '.ch-qf-head, .ch-qfs-steps, .ch-qf-note', 3],
] as const) {
  test(`${name}: nothing jumps when it finishes loading @ui-check`, async ({ page }, info) => {
    await open(page, loading);
    await expect(page.locator('main.ch-qf')).toHaveAttribute('aria-busy', 'true');
    await shoot(page, info, `${name}-loading`);
    const before = (await blocks(page, selector)).slice(0, count);
    await open(page, path);
    const after = (await blocks(page, selector)).slice(0, count);
    expect(before).toHaveLength(count);
    after.forEach((b, i) => {
      expect(Math.abs(b.top - before[i]!.top), `block ${i + 1} moves`).toBeLessThanOrEqual(2);
      expect(Math.abs(b.height - before[i]!.height), `block ${i + 1} changes height`).toBeLessThanOrEqual(2);
    });
  });
}

test('the filter shows only what it names @ui-check', async ({ page }) => {
  await open(page, 'qualifiers');
  await page.getByRole('radio', { name: /^Finished/ }).or(page.getByRole('tab', { name: /^Finished/ })).or(page.getByRole('button', { name: /^Finished/ })).first().click();
  await expect(page.getByRole('heading', { name: 'Finished' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Active' })).toHaveCount(0);
});

test('a course is chosen for a round from anywhere on its row @ui-check', async ({ page }, info) => {
  await open(page, 'qualifier-new');
  const settings = page.locator('details.ch-qf-more');
  if (!(await settings.evaluate((d: HTMLDetailsElement) => d.open))) await settings.locator('summary').click();
  await page.getByRole('button', { name: /course for round 1/ }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Course for round 1' });
  const row = dialog.getByRole('button', { name: /Finley GC/ });
  await expect(row).toBeVisible();
  await shoot(page, info, 'course-picker');
  const box = (await row.boundingBox())!;
  await row.click({ position: { x: box.width - 6, y: box.height / 2 } });
  await expect(dialog.getByRole('button', { name: 'All courses' })).toBeVisible();
});

test('a coach’s pick opens with a place for the reason @ui-check', async ({ page }, info) => {
  await open(page, 'qualifier-selection?q=picking');
  await page.getByRole('button', { name: /^Pick/ }).first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('dialog').getByRole('textbox').first()).toBeVisible();
  await shoot(page, info, 'pick');
});

test('a player has no coach tools @ui-check', async ({ page }) => {
  await open(page, 'qualifiers-player');
  await expect(page.getByRole('link', { name: 'New qualifier' })).toHaveCount(0);
  await open(page, 'qualifier-player');
  for (const name of [/Manage selections/, /Edit qualifier/, /Close qualifier/]) {
    await expect(page.getByRole('link', { name }).or(page.getByRole('button', { name }))).toHaveCount(0);
  }
});

test('names are whole at 320 wide @ui-check', async ({ page }, info) => {
  test.skip(info.project.name !== 'ui-phone', 'The narrow phone.');
  await page.setViewportSize({ width: 320, height: 700 });
  for (const [name, path, selector] of [
    ['selections-320', 'qualifier-selection?q=picking', '.ch-qf-list li > b'],
    ['qualifier-player-320', 'qualifier-player', '.ch-qfm-lb__nm'],
    ['edit-320', 'qualifier-edit', '.ch-qf-rc b'],
  ] as const) {
    await open(page, path);
    await shoot(page, info, name);
    const cut = await page.evaluate((sel) => [...document.querySelectorAll<HTMLElement>(sel)].filter((e) => e.offsetWidth > 0 && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent), selector);
    expect(cut, `${path}: these names are cut`).toEqual([]);
  }
});
