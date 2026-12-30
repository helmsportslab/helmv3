import { expect, test } from '@playwright/test';

// Isolate the production stylesheet cascade from authentication, live roster data and font downloads.
for (const [width, height] of [[320, 537], [402, 874], [412, 823]] as const) {
  test(`Home player links stay in flow and Practice keeps its green header at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const players = ['Alice', 'Taylor', 'Robin', 'Jordan'];
    const statuses = players.map((name) => `<button class="ch-hm-brief__who">${name}</button> posted a new low score.`).join(' ');
    await page.setContent(`
      <div data-ui="clubhouse" class="ch-root">
        <main class="ch-hm ch-hm--coach ch-hm--board">
          <header class="ch-h-bhead"><h1>Welcome</h1>
            <p class="ch-h-bhead__brief">Your team had a busy week on the course. ${statuses}</p>
          </header>
          <button>After</button>
        </main>
        <main class="ch-page ch-prc is-phone">
          <header class="ch-prc-h"><div>
            <h1 class="ch-large-title">Practice</h1>
            <a href="#insights" class="ch-btn ch-btn--ghost ch-btn--on-green">Insights and planned hours</a>
          </div></header>
          <div class="ch-prc-tabs"></div>
        </main>
      </div>`);
    for (const sheet of ['tokens', 'base', 'home', 'practice', 'ui', 'shell']) {
      await page.addStyleTag({ path: `src/clubhouse/styles/${sheet}.css` });
    }
    const brief = page.locator('.ch-h-bhead__brief');
    expect(await brief.evaluate((el) => el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth)).toBe(true);
    for (const name of [...players, 'After']) {
      await page.keyboard.press('Tab');
      const target = page.getByRole('button', { name });
      await expect(target).toBeFocused();
      await expect(target).toBeInViewport();
      expect(await brief.evaluate((el) => el.scrollTop)).toBe(0);
    }
    await expect(page.locator('.ch-prc-h')).toHaveCSS('background-color', 'rgb(10, 51, 31)');
    await expect(page.getByRole('heading', { name: 'Practice' })).toHaveCSS('color', 'rgb(244, 241, 232)');
    await expect(page.getByRole('link')).toHaveCSS('color', 'rgb(244, 238, 221)');
  });
}

function luminance(rgb: string) {
  const [r, g, b] = rgb.match(/[\d.]+/g)!.slice(0, 3).map((channel) => {
    const c = Number(channel) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

for (const width of [320, 390, 1024, 1440]) {
  test(`Coach panels, feature ink and Ask focus at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await page.setContent(`
      <div class="ch-root" data-ui="clubhouse" data-ch-role="coach">
        <div class="ch-h-tile">
          <div class="ch-h-tile__head"><h2 class="ch-h-tile__title">Team scoring</h2></div>
        </div>
        <div class="ch-h-up" style="background:var(--ch-feature-bg)"><span class="ch-h-cd">50:00</span></div>
        <section class="ch-ask ch-ask-a ${width < 821 ? 'is-phone' : ''}">
          <div class="ch-ask-main" style="height:400px;--ch-ask-dock-h:130px">
            <div class="ch-ask-scroll is-thread" style="overflow:auto;height:400px">
              <div style="height:800px"></div><a href="#source">Open source</a>
            </div>
            <div class="ch-ask-dock" style="height:130px"><textarea aria-label="Follow up"></textarea></div>
          </div>
        </section>
      </div>`);
    for (const sheet of ['tokens', 'base', 'home', 'ui', 'coachhelm-ask', 'coachhelm-ask-v2', 'coachhelm-ask-a']) {
      await page.addStyleTag({ path: `src/clubhouse/styles/${sheet}.css` });
    }
    for (const theme of ['light', 'dark']) {
      await page.evaluate((t) => document.documentElement.setAttribute('data-fw-theme', t), theme);
      for (const selector of ['.ch-h-tile__title', '.ch-h-cd']) {
        const [ink, fill] = await page.locator(selector).evaluate((el) =>
          [getComputedStyle(el).color, getComputedStyle(el.parentElement!).backgroundColor] as const,
        );
        expect(fill).not.toContain('rgba');
        const a = luminance(ink);
        const b = luminance(fill);
        expect((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)).toBeGreaterThanOrEqual(4.5);
      }
    }
    await expect(page.locator('.ch-ask-scroll')).toHaveCSS('mask-image', 'none');
    const source = page.getByRole('link');
    await source.focus();
    const link = (await source.boundingBox())!;
    const dock = (await page.locator('.ch-ask-dock').boundingBox())!;
    expect(link.y + link.height).toBeLessThan(dock.y);
    await page.keyboard.press('Tab');
    await expect(page.getByRole('textbox')).toBeFocused();
  });
}
