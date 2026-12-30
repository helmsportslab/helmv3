import { test, expect, type Locator, type Page, type TestInfo } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

// Opt-in prevents the ordinary authenticated suite from accidentally running dev fixtures.
const enabled = process.env.CH_QUALITY === '1';
test.skip(!enabled, 'Use CH_QUALITY=1 with playwright.clubhouse.config.ts (development fixtures).');
const full = process.env.CH_FULL === '1';
const sizes = full ? [
  { width: 390, height: 480 }, { width: 430, height: 932 },
  { width: 768, height: 600 }, { width: 1280, height: 800 },
] : [{ width: 390, height: 480 }];
const phoneKinds = full ? ['Modal', 'FormSheet', 'ListSheet', 'PickerSheet', 'ActionSheet', 'RecFormSheet', 'RecPickSheet', 'RecActionSheet'] : ['Modal', 'FormSheet', 'RecPickSheet'];

async function fixture(page: Page) {
  const response = await page.goto('/clubhouse-preview/popup-lab');
  expect(response?.status(), 'Development popup fixture unavailable; production intentionally returns 404').toBe(200);
  await expect(page.locator('.ch-popup-lab')).toHaveAttribute('data-ready', 'true');
  await page.evaluate(() => document.fonts.ready);
  // Next's development indicator is diagnostic chrome, outside the Clubhouse fixture.
  await page.addStyleTag({ content: 'nextjs-portal { display: none !important; }' });
}

async function bounded(surface: Locator, page: Page) {
  await expect(surface).toBeVisible();
  // Wait for real entrance motion to settle before measuring. Screenshot animation disabling
  // happens only below; normal-motion behavioral assertions still exercise entrance/exit.
  await expect.poll(async () => surface.evaluate((element) => {
    const r = element.getBoundingClientRect();
    return r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1;
  })).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
}

async function capture(page: Page, info: TestInfo, name: string) {
  const screenshot = await page.screenshot({ animations: 'disabled' });
  await info.attach(name, { body: screenshot, contentType: 'image/png' });
  // Candidate capture is a local review step, never approval or CI baseline updating.
  if (process.env.CH_CAPTURE_DIR) {
    const folder = path.resolve(process.env.CH_CAPTURE_DIR, info.project.name);
    await mkdir(folder, { recursive: true });
    await writeFile(path.join(folder, `${name}.png`), screenshot);
    await writeFile(path.join(folder, `${name}.json`), JSON.stringify({
      project: info.project.name, viewport: page.viewportSize(),
      browserVersion: page.context().browser()?.version(), platform: process.platform,
      capturedAt: new Date().toISOString(), reviewStatus: 'unreviewed candidate',
    }, null, 2));
  }
  if (process.env.CH_VISUAL === '1') {
    const filename = `${name}.png`;
    expect(existsSync(info.snapshotPath(filename)), `Missing reviewed baseline: ${info.snapshotPath(filename)}. Capture artifacts, review them, and supply CH_VISUAL_BASELINES; CI never creates baselines.`).toBe(true);
    await expect(page).toHaveScreenshot(filename);
  }
}

for (const size of sizes) {
  // Settings/Recruiting phone sheets have styles and route owners only at
  // <=820px. Desktop production uses Modal (see POPUP_AUDIT and ProspectForm).
  // Exercise every phone primitive at supported sizes and Modal/menus on desktop.
  const kinds = size.width <= 820 ? phoneKinds : ['Modal'];
  test.describe(`${size.width}x${size.height}`, () => {
    test.use({ viewport: size });
    for (const kind of kinds) {
      test(`${kind} long content stays usable @smoke`, async ({ page }, info) => {
        await fixture(page);
        await page.getByLabel('Long content', { exact: true }).check();
        const opener = page.getByRole('button', { name: kind, exact: true });
        // Safari pointer activation does not focus a button; exercise the keyboard
        // opener explicitly so focus restoration checks the real keyboard contract.
        await opener.focus();
        await page.keyboard.press('Enter');
        const dialog = page.locator('dialog[open]');
        await expect(dialog).toHaveCount(1);
        // RecActionSheet renders the shared ActionSheet since #2361, so the dialog itself is its surface.
        const surface = kind === 'ActionSheet' || kind === 'RecActionSheet' ? dialog : dialog.locator('.ch-modal__panel, .ch-fsheet').first();
        await bounded(surface, page);
        // Native modal inertness prevents focusing the page beneath it.
        expect(await opener.evaluate((element) => {
          element.focus();
          return document.activeElement !== element;
        })).toBe(true);
        for (let i = 0; i < 4; i++) {
          await page.keyboard.press('Tab');
          expect(await dialog.evaluate((element) => {
            // Both engines permit Tab into browser chrome. At that boundary
            // activeElement is body and the document is blurred; no page
            // control may receive focus beneath the still-modal dialog.
            return element.matches(':modal') && (
              element.contains(document.activeElement) ||
              (document.activeElement === document.body && !document.hasFocus())
            );
          })).toBe(true);
        }
        const lastField = dialog.getByRole('textbox', { name: 'Field 24', exact: true });
        if (await lastField.count()) {
          await lastField.focus();
          await bounded(lastField, page);
          await lastField.fill('Edited locally');
          await expect(lastField).toHaveValue('Edited locally');
          await dialog.evaluate((element) => {
            for (const child of element.querySelectorAll('*')) {
              if (child.scrollHeight > child.clientHeight) child.scrollTop = 0;
            }
          });
        } else if (kind === 'PickerSheet') {
          await dialog.getByRole('radio').last().scrollIntoViewIfNeeded();
          await bounded(dialog.getByRole('radio').last(), page);
        }
        await capture(page, info, `${kind}-${size.width}x${size.height}`);
        const axe = await new AxeBuilder({ page }).include('dialog[open]').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
        expect(axe.violations).toEqual([]);
        await page.keyboard.press('Escape');
        await expect(dialog).toHaveCount(0);
        await expect(opener).toBeFocused();
      });
    }
    test('nested menu keyboard, containment and focus return @smoke', async ({ page }, info) => {
      await fixture(page);
      await page.getByLabel('Long content', { exact: true }).check();
      await page.getByRole('button', { name: 'Modal', exact: true }).click();
      const dialog = page.locator('dialog[open]');
      const actions = dialog.getByRole('button', { name: 'Actions', exact: true });
      await actions.click();
      const menu = page.getByRole('menu', { name: 'Nested actions' });
      await bounded(menu, page);
      // MENU-01 (Menu.tsx): focus lands on the menu itself, never on a row; End and Home step into the rows.
      await expect(menu).toBeFocused();
      await page.keyboard.press('End');
      await expect(menu.getByRole('menuitem').last()).toBeFocused();
      await bounded(menu.getByRole('menuitem').last(), page);
      await page.keyboard.press('Home');
      await expect(menu.getByRole('menuitem').first()).toBeFocused();
      await page.keyboard.press('ArrowDown');
      await expect(menu.getByRole('menuitem').nth(1)).toBeFocused();
      await capture(page, info, `nested-menu-${size.width}x${size.height}`);
      await page.keyboard.press('Escape');
      await expect(menu).toHaveCount(0);
      await expect(dialog).toBeVisible();
      await expect(actions).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
    });
    test('tall page menu stays within short viewport @smoke', async ({ page }, info) => {
      await fixture(page);
      await page.getByRole('button', { name: 'Tall menu' }).click();
      const menu = page.getByRole('menu', { name: 'Page actions' });
      await bounded(menu, page);
      await page.keyboard.press('End');
      await expect(menu.getByRole('menuitem').last()).toBeFocused();
      await bounded(menu.getByRole('menuitem').last(), page);
      await capture(page, info, `tall-menu-${size.width}x${size.height}`);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('button', { name: 'Tall menu' })).toBeFocused();
    });
  });
}

test('keyboard alternatives reveal without covering their message or conversation row', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/clubhouse-preview/messages');
  // The phone board opens on the conversation list; open the first thread.
  // The row itself: since the swipe rows (#2361) each row also holds its hidden swipe and keyboard action buttons.
  // Messages v2 (#2497) dropped the date sections the old selector named (`.ch-ms-sec.is-date`), so this click waited
  // two minutes on every run from then on; the first conversation row is the same target.
  await page.locator('.ch-msp-list button.ch-ms-row').first().click();
  const thread = page.locator('.ch-msp-thread');
  await expect(thread).toBeInViewport();
  await expect.poll(() => thread.evaluate(element => Math.round(element.getBoundingClientRect().left))).toBe(0);
  const action = thread.locator('button.ch-sr-only--focusable').first();
  await page.keyboard.press('Tab');
  await action.focus();
  await expect(action).toBeFocused();
  expect(await action.evaluate(element => ({ clip: getComputedStyle(element).clip, position: getComputedStyle(element).position }))).toEqual({ clip: 'auto', position: 'static' });
  // Read both boxes in one frame, and wait for the focus scroll to settle: two separate boundingBox() reads while the
  // thread was still scrolling compared positions from different frames (flaked once in chromium-reduce, 2026-10-14).
  await expect
    .poll(() =>
      action.evaluate(element => {
        const message = element.parentElement!.querySelector('.ch-ms-msg__stack')!.getBoundingClientRect();
        return Math.round(element.getBoundingClientRect().top - (message.top + message.height - 1));
      }),
    )
    .toBeGreaterThanOrEqual(0);

  // Opening the thread updates the URL; a fresh page avoids that late navigation racing this one.
  // The wrapped form of the same alternative: a hidden span whose button shows it. This read the CoachHelm priorities list
  // in Settings until #3246 took that list out of the app; from then on it waited two minutes for a control nobody has. A
  // conversation row's Actions button (it stands in for the swipe and the hold) is the same pattern on a live screen.
  const inbox = await page.context().newPage();
  await inbox.setViewportSize({ width: 390, height: 844 });
  await inbox.goto('/clubhouse-preview/messages');
  const swipe = inbox.locator('.ch-msp-list .ch-ms-swipe').first();
  const row = swipe.locator('button.ch-ms-row');
  await expect(row).toBeVisible();
  const move = swipe.locator('.ch-sr-only--focusable button:not(:disabled)').first();
  await inbox.keyboard.press('Tab');
  await move.focus();
  await expect(move).toBeFocused();
  const wrapper = move.locator('..');
  expect(await wrapper.evaluate(element => getComputedStyle(element).clip)).toBe('auto');
  // One frame for both boxes, as above: the focused button stands below the row, never over its name or message.
  await expect
    .poll(() =>
      move.evaluate(element => {
        const conversation = element.closest('.ch-ms-swipe')!.querySelector('button.ch-ms-row')!.getBoundingClientRect();
        return Math.round(element.getBoundingClientRect().top - (conversation.top + conversation.height - 1));
      }),
    )
    .toBeGreaterThanOrEqual(0);
});
