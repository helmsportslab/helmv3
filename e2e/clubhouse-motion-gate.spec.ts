import { test, expect, type Page } from '@playwright/test';
import { appendFile, mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { GATE_SCREENS } from './clubhouse-gate/screens';
import { MOTION_KNOWN } from './clubhouse-gate/motion-known';
import { DESK_PAGE, DESK_SAMPLER, PALETTE_ROW, backPageRows, judgeBack, judgePalette, type DeskRow, type DeskTag } from './clubhouse-gate/desk';
import { INTERRUPT_SAMPLER, judgeInterrupt, type InterruptRow } from './clubhouse-gate/interrupt';
import { judgeIdle, judgeMotion, motionTokens, namedBeats, type IdleRow, type MotionRow, type NamedBeat } from './clubhouse-gate/motion';

/**
 * The motion gate: what actually animates on each gate screen in WebKit at phone width (tier W), read from the browser's
 * own animation list on every frame from the first one, and judged against the motion doctrine (D-64,
 * `.claude/rules/clubhouse.md`):
 *   - layout:    nothing animates a layout property (width, height, top, margin, padding, font-size, gap, ...);
 *   - token:     every finite animation runs for one of the six vocabulary durations (3.2: press 110, quick 180, base 260,
 *                release 280, marks 360, reveal 520), a named beat on its own element (the tap-Back pop 312 on the page
 *                transition, the palette 100 on .ch-cmd, the pulse 390 on .ch-pulse), or a settle (the iOS curve, 200 to
 *                520 ms: chSpringCurve on WebKit before 27.3);
 *   - first-paint: a screen opening paints at once: no finite animation other than the whole-page crossfade, and no
 *                stagger (a delayed entrance) on first paint (Q-153, "no routine staggers");
 *   - reduced:   under Reduce Motion every travel is a 180 ms opacity fade (MOTION-AND-VISUAL 3.11): on first paint nothing
 *                runs but the page crossfade, on an interaction only that fade, and the loops stop;
 *   - idle:      after load and a second of idle nothing runs at all, loops included (3.1: content never moves on its own;
 *                the working dots run only while work runs).
 * Then every popup kind is opened on the popup lab (sheets, the modal, the action sheet: the motion people see most) and
 * what its opening animates is judged the same way, without the first-paint rule.
 * Last, the interruption probe (motion audit 2026-12-03, B3): the bell's drop and a sheet are reversed mid-flight, and
 * their offset, sampled every frame, must turn from where it is: no pop and no teleport (clubhouse-gate/interrupt.ts).
 * And on a desktop window: the search opens within 320 ms and closes in 110 with no result row moving, and a
 * history Back's page crossfade never runs on an ease-in (clubhouse-gate/desk.ts).
 * A screen's known breaks are in `clubhouse-gate/motion-known.ts`; a new one fails, and the list only shrinks.
 * It cannot judge smoothness or feel: that is tier D (`helm-safari-performance`).
 *
 *   CH_QUALITY=1 CH_BASE=http://127.0.0.1:3100 npx playwright test -c playwright.clubhouse.config.ts --project motion-phone
 *   CH_MOTION_REPORT=<file.jsonl> also writes every screen's raw rows.
 */
test.skip(process.env.CH_QUALITY !== '1', 'Use CH_QUALITY=1 with playwright.clubhouse.config.ts.');

const WATCH_MS = 2500;

/** Injected before any page script: every Animation the document holds on any frame, deduped by object. */
function recorder() {
  const w = window as unknown as { __chMotion: unknown[] };
  if (w.__chMotion) return;
  w.__chMotion = [];
  const seen = new WeakSet<Animation>();
  const t0 = performance.now();
  const describe = (el: Element | null | undefined) => {
    if (!el || el.nodeType !== 1) return String(el);
    const cls = (el.getAttribute('class') || '').trim().split(/\s+/).filter(Boolean).slice(0, 2).map((c) => `.${c}`).join('');
    return `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${cls}`;
  };
  const tick = () => {
    for (const a of document.getAnimations()) {
      if (seen.has(a)) continue;
      seen.add(a);
      const effect = a.effect as KeyframeEffect | null;
      const timing = effect?.getComputedTiming?.() ?? {};
      let frames: Keyframe[];
      try { frames = effect?.getKeyframes?.() ?? []; } catch { frames = []; }
      const named = a as Animation & { animationName?: string; transitionProperty?: string };
      let props = [...new Set(frames.flatMap((f) => Object.keys(f)))].filter((p) => !['offset', 'computedOffset', 'easing', 'composite'].includes(p));
      if (!props.length && named.transitionProperty) props = [named.transitionProperty];
      // A CSS keyframe animation's effect timing is linear; its curve is on the keyframes.
      const ownEase = (effect?.getTiming?.().easing as string | undefined) ?? 'linear';
      const easing = ownEase !== 'linear' ? ownEase : (frames.find((f) => f.easing && f.easing !== 'linear')?.easing ?? 'linear');
      w.__chMotion.push({
        easing,
        at: Math.round(performance.now() - t0),
        kind: a.constructor.name,
        name: named.animationName || named.transitionProperty || a.id || '',
        props: props.map((p) => p.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)),
        duration: typeof timing.duration === 'number' ? Math.round(timing.duration) : null,
        delay: Math.round(Number(timing.delay ?? 0)),
        iterations: timing.iterations === Infinity ? 'infinite' : timing.iterations ?? 1,
        target: describe(effect?.target as Element | null),
        pseudo: effect?.pseudoElement ?? null,
        // A scroll-driven animation (animation-timeline: scroll()) moves with the person's scroll, not on its own.
        timeline: !a.timeline ? 'none' : a.timeline === document.timeline ? 'document' : a.timeline.constructor.name,
      });
    }
    // Runs until record() stops it, so a slow hydration on a CI runner cannot push an entrance out of the window.
    if (!(window as unknown as { __chMotionStop?: boolean }).__chMotionStop) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/** Records every Animation that appears in the next `ms`, from a fresh list (for an interaction after load). */
async function watch(page: Page, ms: number, act: () => Promise<void>): Promise<MotionRow[]> {
  await page.evaluate(() => {
    const w = window as unknown as { __chWatch: { rows: unknown[]; seen: WeakSet<Animation>; t0: number; on: boolean } };
    w.__chWatch = { rows: [], seen: new WeakSet(document.getAnimations()), t0: performance.now(), on: true };
    const tick = () => {
      for (const a of document.getAnimations()) {
        if (w.__chWatch.seen.has(a)) continue;
        w.__chWatch.seen.add(a);
        const effect = a.effect as KeyframeEffect | null;
        const timing = effect?.getComputedTiming?.() ?? {};
        let frames: Keyframe[];
        try { frames = effect?.getKeyframes?.() ?? []; } catch { frames = []; }
        const named = a as Animation & { animationName?: string; transitionProperty?: string };
        let props = [...new Set(frames.flatMap((f) => Object.keys(f)))].filter((p) => !['offset', 'computedOffset', 'easing', 'composite'].includes(p));
        if (!props.length && named.transitionProperty) props = [named.transitionProperty];
        const el = effect?.target as Element | null;
        const cls = el ? (el.getAttribute('class') || '').trim().split(/\s+/).filter(Boolean).slice(0, 2).map((c) => `.${c}`).join('') : '';
        const ownEase = (effect?.getTiming?.().easing as string | undefined) ?? 'linear';
        const easing = ownEase !== 'linear' ? ownEase : (frames.find((f) => f.easing && f.easing !== 'linear')?.easing ?? 'linear');
        w.__chWatch.rows.push({
          easing,
          at: Math.round(performance.now() - w.__chWatch.t0), kind: a.constructor.name, name: named.animationName || named.transitionProperty || a.id || '',
          props: props.map((p) => p.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)),
          duration: typeof timing.duration === 'number' ? Math.round(timing.duration) : null, delay: Math.round(Number(timing.delay ?? 0)),
          iterations: timing.iterations === Infinity ? 'infinite' : timing.iterations ?? 1,
          target: el ? `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${cls}` : String(el), pseudo: effect?.pseudoElement ?? null,
          timeline: !a.timeline ? 'none' : a.timeline === document.timeline ? 'document' : a.timeline.constructor.name,
        });
      }
      if (w.__chWatch.on) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await act();
  await page.waitForTimeout(ms);
  return page.evaluate(() => {
    const w = window as unknown as { __chWatch: { rows: MotionRow[]; on: boolean } };
    w.__chWatch.on = false;
    return w.__chWatch.rows;
  });
}

async function record(page: Page, url: string, tap: string | undefined): Promise<MotionRow[]> {
  await page.addInitScript(recorder);
  const response = await page.goto(url, { waitUntil: 'load' }).catch(() => page.goto(url, { waitUntil: 'load' }));
  expect(response?.status(), `${url} did not render`).toBe(200);
  if (tap) await page.locator(tap).first().click();
  // The window is measured from hydration, not from the first byte: what a screen does as it opens happens after the
  // client takes over, and a CI runner hydrates seconds later than a Mac.
  await page.locator('.ch-root[data-hydrated]').first().waitFor({ state: 'attached', timeout: 30_000 }).catch(() => {});
  await page.waitForTimeout(WATCH_MS);
  return page.evaluate(() => {
    const w = window as unknown as { __chMotion: MotionRow[]; __chMotionStop?: boolean };
    w.__chMotionStop = true;
    return w.__chMotion;
  });
}

/** What still runs a second after `record` has finished watching (load, hydration and WATCH_MS already passed). */
async function idleRows(page: Page): Promise<IdleRow[]> {
  await page.waitForTimeout(1000);
  return page.evaluate(() => {
    const describe = (el: Element | null | undefined) => {
      if (!el || el.nodeType !== 1) return String(el);
      const cls = (el.getAttribute('class') || '').trim().split(/\s+/).filter(Boolean).slice(0, 2).map((c) => `.${c}`).join('');
      return `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${cls}`;
    };
    return document
      .getAnimations()
      .filter((a) => a.playState === 'running')
      .map((a) => {
        const effect = a.effect as KeyframeEffect | null;
        const named = a as Animation & { animationName?: string; transitionProperty?: string };
        const iterations = effect?.getComputedTiming?.().iterations;
        return {
          kind: a.constructor.name,
          name: named.animationName || named.transitionProperty || a.id || '',
          target: describe(effect?.target as Element | null),
          pseudo: effect?.pseudoElement ?? null,
          iterations: iterations === Infinity ? ('infinite' as const) : (iterations ?? 1),
          timeline: !a.timeline ? 'none' : a.timeline === document.timeline ? 'document' : a.timeline.constructor.name,
        };
      });
  });
}

/**
 * A new break fails. A known break that did not show this run is noted, not failed: some of them depend on timing (a
 * Reduce Motion fade can land before or after the window opens), so absence in one run is not proof of a fix. Delete a
 * line from motion-known.ts when its fix lands.
 */
function expectKnown(key: string, breaks: string[]) {
  const known = new Set(MOTION_KNOWN[key] ?? []);
  const unseen = [...known].filter((b) => !breaks.includes(b));
  if (unseen.length) test.info().annotations.push({ type: 'known motion break not seen this run', description: `${key}: ${unseen.join(' | ')}` });
  expect(breaks.filter((b) => !known.has(b)), `${key}: new motion breaks (fix them; e2e/clubhouse-gate/motion-known.ts only shrinks)`).toEqual([]);
}

let tokens: Set<number>;
let beats: NamedBeat[];
test.beforeAll(async () => {
  const css = await readFile(path.resolve('src/clubhouse/styles/tokens.css'), 'utf8');
  tokens = motionTokens(css);
  beats = namedBeats(css);
});

for (const reduced of [false, true]) {
  test.describe(reduced ? 'reduce' : 'motion', () => {
    test.use({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
    for (const screen of GATE_SCREENS.filter((s) => s.phone)) {
      test(`${screen.lane} ${screen.id} ${reduced ? 'reduce' : 'motion'} @motion`, async ({ page }) => {
        const rows = await record(page, screen.path, screen.tap);
        if (process.env.CH_MOTION_REPORT) {
          await mkdir(path.dirname(process.env.CH_MOTION_REPORT), { recursive: true });
          await appendFile(process.env.CH_MOTION_REPORT, `${JSON.stringify({ screen: screen.id, reduced, rows })}\n`);
        }
        const key = `${screen.id}|${reduced ? 'reduce' : 'motion'}`;
        const idle = judgeIdle(await idleRows(page));
        expectKnown(key, [...judgeMotion(rows, { reduced, tokens, beats }), ...idle].sort());
      });
    }

    // A window change on Stats (3.7): the marks glide over 360 ms, the thumb slides over 260; under Reduce Motion only a
    // 180 ms fade. The player's own Stats fixture, the window switch pressed the way a person presses it.
    test(`STATS window change ${reduced ? 'reduce' : 'motion'} @motion`, async ({ page }) => {
      await record(page, '/clubhouse-preview/player', undefined);
      const choice = page.getByRole('radio', { name: 'Last 5', exact: true }).first();
      if (!(await choice.count())) test.skip(true, 'the player Stats fixture has no Last 5 choice');
      const rows = await watch(page, 1200, () => choice.click());
      if (process.env.CH_MOTION_REPORT) await appendFile(process.env.CH_MOTION_REPORT, `${JSON.stringify({ screen: 'stats-window', reduced, rows })}\n`);
      expectKnown(`stats-window|${reduced ? 'reduce' : 'motion'}`, judgeMotion(rows, { reduced, tokens, beats, phase: 'interaction' }));
    });

    // The popups, opened the way a person opens them (the button), each in a fresh lab so nothing is mid-exit.
    for (const kind of ['Modal', 'FormSheet', 'ListSheet', 'PickerSheet', 'ActionSheet', 'RecFormSheet', 'RecPickSheet', 'RecActionSheet']) {
      test(`POPUP ${kind} opens ${reduced ? 'reduce' : 'motion'} @motion`, async ({ page }) => {
        const response = await page.goto('/clubhouse-preview/popup-lab');
        expect(response?.status(), 'popup lab did not render').toBe(200);
        await expect(page.locator('.ch-popup-lab')).toHaveAttribute('data-ready', 'true');
        await page.waitForTimeout(300);
        const rows = await watch(page, 1200, () => page.getByRole('button', { name: kind, exact: true }).click());
        await expect(page.locator('dialog[open]')).toHaveCount(1);
        if (process.env.CH_MOTION_REPORT) await appendFile(process.env.CH_MOTION_REPORT, `${JSON.stringify({ screen: `popup-${kind}`, reduced, rows })}\n`);
        // Opening a popup must move something when motion is allowed; an empty list would mean the recorder saw nothing.
        if (!reduced) expect(rows.length, `${kind} opened with no animation recorded`).toBeGreaterThan(0);
        const key = `popup-${kind}|${reduced ? 'reduce' : 'motion'}`;
        expectKnown(key, judgeMotion(rows, { reduced, tokens, beats, phase: 'interaction' }));
      });
    }
  });
}

// B3 (motion audit 2026-12-03): every motion can be caught mid-flight and sent back without a jump. The bell's drop is
// toggled shut 150 ms into opening, and a sheet is sent back with Escape 120 ms into rising; their vertical offset is
// sampled every frame and judged by judgeInterrupt (a pop as it turns, or a teleport, fails). Motion on only: under
// Reduce Motion both are fades with nothing to reverse.
test.describe('interrupt', () => {
  test.use({ reducedMotion: 'no-preference' });

  async function trace(page: Page, selector: string, first: () => Promise<void>, second: () => Promise<void>, at: number): Promise<InterruptRow[]> {
    await page.evaluate(INTERRUPT_SAMPLER);
    const rows = page.evaluate(([sel, ms]) => (window as unknown as { __chTrace: (s: string, m: number) => Promise<InterruptRow[]> }).__chTrace(sel as string, ms as number), [selector, 1100] as const);
    await first();
    await page.waitForTimeout(at);
    await second();
    return rows;
  }

  test('INTERRUPT the bell reversed 150 ms into opening @motion', async ({ page }) => {
    const response = await page.goto('/clubhouse-preview/home');
    expect(response?.status(), 'home fixture did not render').toBe(200);
    await page.locator('.ch-root[data-hydrated]').first().waitFor({ state: 'attached', timeout: 30_000 }).catch(() => {});
    const bell = page.locator('button[aria-label^="Notifications"]').first();
    if (!(await bell.count())) test.skip(true, 'the home fixture has no bell');
    await page.waitForTimeout(1500);
    const rows = await trace(page, '.ch-bst', () => bell.click(), () => bell.click(), 150);
    if (process.env.CH_MOTION_REPORT) await appendFile(process.env.CH_MOTION_REPORT, `${JSON.stringify({ screen: 'interrupt-bell', rows })}\n`);
    expect(rows.filter(([, y]) => typeof y === 'number').length, 'the bell drop was never sampled').toBeGreaterThan(5);
    expect(judgeInterrupt(rows, 'bell')).toEqual([]);
  });

  test('INTERRUPT the phone modal sheet sent back 120 ms into rising @motion', async ({ page }) => {
    const response = await page.goto('/clubhouse-preview/popup-lab');
    expect(response?.status(), 'popup lab did not render').toBe(200);
    await expect(page.locator('.ch-popup-lab')).toHaveAttribute('data-ready', 'true');
    await page.waitForTimeout(300);
    const rows = await trace(page, 'dialog[open] .ch-modal__panel', () => page.getByRole('button', { name: 'Modal', exact: true }).click(), () => page.keyboard.press('Escape'), 120);
    if (process.env.CH_MOTION_REPORT) await appendFile(process.env.CH_MOTION_REPORT, `${JSON.stringify({ screen: 'interrupt-sheet', rows })}\n`);
    expect(rows.filter(([, y]) => typeof y === 'number').length, 'the sheet panel was never sampled').toBeGreaterThan(5);
    expect(judgeInterrupt(rows, 'sheet')).toEqual([]);
  });
});

// The desktop interaction checks (motion audit 2026-12-03, Lane 1): the search's beats and still rows, and a
// history Back that never runs on an ease-in. WebKit at a desktop window, motion on.
test.describe('desk', () => {
  test.use({ reducedMotion: 'no-preference', viewport: { width: 1440, height: 900 } });

  async function deskWatch(page: Page, tags: DeskTag[], ms: number, act: () => Promise<unknown>): Promise<DeskRow[]> {
    await page.evaluate((t) => (window as unknown as { __chDesk: { start: (t: DeskTag[]) => void } }).__chDesk.start(t), tags);
    await act();
    await page.waitForTimeout(ms);
    return page.evaluate(() => (window as unknown as { __chDesk: { stop: () => DeskRow[] } }).__chDesk.stop());
  }

  async function openHome(page: Page) {
    const response = await page.goto('/clubhouse-preview/home');
    expect(response?.status(), 'home fixture did not render').toBe(200);
    await page.locator('.ch-root[data-hydrated]').first().waitFor({ state: 'attached', timeout: 30_000 }).catch(() => {});
    await page.waitForTimeout(1500);
    await page.evaluate(DESK_SAMPLER);
  }

  test('DESK the search opens within 320 ms, closes in 110, and no result row moves @motion', async ({ page }) => {
    await openHome(page);
    const tags: DeskTag[] = [['panel', '.ch-cmd-panel', 'self'], ['row', PALETTE_ROW, 'inside']];
    const open = await deskWatch(page, tags, 600, () => page.keyboard.press('ControlOrMeta+k'));
    const panel = page.locator('.ch-cmd-panel');
    if (!(await panel.count())) test.skip(true, 'the palette did not open on the home fixture');
    await expect(panel).toBeVisible();
    const typed = await deskWatch(page, tags, 500, () => page.keyboard.type('st'));
    const close = await deskWatch(page, tags, 600, () => page.keyboard.press('Escape'));
    if (process.env.CH_MOTION_REPORT) await appendFile(process.env.CH_MOTION_REPORT, `${JSON.stringify({ screen: 'desk-palette', open, typed, close })}\n`);
    expect(judgePalette({ open, typed, close })).toEqual([]);
  });

  test('DESK a history Back crossfades on no ease-in @motion', async ({ page }) => {
    await openHome(page);
    // A second history entry on another page, taken by the router as a client navigation; Back then returns from it.
    await page.evaluate(() => history.pushState(history.state, '', '/clubhouse-preview/popup-lab'));
    await page.waitForTimeout(800);
    const tags: DeskTag[] = [['page', DESK_PAGE, 'self']];
    const rows = await deskWatch(page, tags, 800, () => page.evaluate(() => history.back()));
    if (process.env.CH_MOTION_REPORT) await appendFile(process.env.CH_MOTION_REPORT, `${JSON.stringify({ screen: 'desk-back', rows })}\n`);
    if (!backPageRows(rows).length) test.skip(true, 'the Back drew no page crossfade (the router did not take the history entry)');
    expect(judgeBack(rows)).toEqual([]);
  });
});
