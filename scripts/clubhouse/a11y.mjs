#!/usr/bin/env node
/* global document, MutationObserver -- the sideways check and the dark-theme pin run inside the page */
/**
 * Accessibility scan of every Clubhouse preview screen and state with axe-core
 * (WCAG 2.1 and 2.2 AA, contrast included). Needs the dev server:
 *
 *   npm run dev -- -p 3100        (in another terminal)
 *   npm run clubhouse:a11y        (CH_BASE=http://localhost:3100 by default)
 *   npm run clubhouse:a11y -- home settings   (only these screens)
 *
 * CH_ENGINES=chromium,webkit CH_MOTION=no-preference,reduce CH_WIDTHS=390,430
 * CH_HEIGHTS=480,844 customizes the engine/motion/viewport cross product.
 * CH_SCHEME=light,dark adds the night palette (default light). Dark pins
 * html[data-fw-theme='dark'], the attribute the app's theme script sets on
 * /golf routes, because the preview routes do not run that script.
 * These are development fixtures, not production/device evidence.
 *
 * Exits 1 when any page has a violation. A second, whole-document pass prints
 * page-level, best-practice and experimental axe rules as `warn` lines; those
 * never fail the run. The catalog's accessibility rows (kind 8) cite this scan.
 */
import { pathToFileURL } from 'node:url';

const BASE = process.env.CH_BASE ?? 'http://localhost:3100';

/**
 * Every preview screen and the states that change what is on the page. An
 * optional third entry opens something first: `{ wide, phone }` selectors
 * clicked at 1280px and at 390px (an array is clicked in order, to reach a
 * screen two taps deep on the phone).
 */
export const CH_A11Y_PAGES = [
  ['shell', '/clubhouse-preview/settings', { wide: '.ch-topbar button[aria-label^="Notifications"]', phone: ['.ch-topbar .ch-sw:visible', '.ch-strip__me'] }],
  ['shell', '/clubhouse-preview/settings?bell=empty', { wide: '.ch-topbar button[aria-label^="Notifications"]' }],
  // The phone Settings screen draws its own large title with no bell, so the phone bell is opened from Home.
  ['shell', '/clubhouse-preview/home?bell=empty', { phone: '.ch-topbar button[aria-label^="Notifications"]' }],
  ['shell', '/clubhouse-preview/home', { phone: '.ch-topbar button[aria-label^="Notifications"]' }],
  ['home', '/clubhouse-preview/home'],
  ['home', '/clubhouse-preview/home?state=empty'],
  ['home', '/clubhouse-preview/home?state=failed'],
  ['home', '/clubhouse-preview/home?state=loading'],
  ['home', '/clubhouse-preview/home?state=error'],
  ['roster', '/clubhouse-preview/roster'],
  ['roster', '/clubhouse-preview/roster?state=empty'],
  ['roster', '/clubhouse-preview/roster?state=failed'],
  ['roster', '/clubhouse-preview/roster?state=loading'],
  ['roster', '/clubhouse-preview/roster?state=partial', { wide: '.ch-rs-who', phone: '.ch-rsm-row' }],
  ['roster', '/clubhouse-preview/roster', { wide: '[aria-label="List view"]' }],
  ['roster', '/clubhouse-preview/roster?player=jonah', { phone: '.ch-pbar__icon[aria-label="Player actions"]' }],
  ['roster', '/clubhouse-preview/roster', { phone: '.ch-rsx-req' }],
  ['roster', '/clubhouse-preview/roster?player=luca'],
  ['stats-team', '/clubhouse-preview/stats'],
  ['stats-team', '/clubhouse-preview/stats?state=empty'],
  ['stats-team', '/clubhouse-preview/stats?state=loading'],
  ['stats-team', '/clubhouse-preview/stats?state=failed'],
  ['stats-team', '/clubhouse-preview/stats?state=partial'],
  ['stats-team', '/clubhouse-preview/stats?state=crash'],
  // The round filter: a filter on, none matching, two rounds; then its sheet (type, holes, time, course, the round list) open.
  ['stats-team', '/clubhouse-preview/stats?state=filtered'],
  ['stats-team', '/clubhouse-preview/stats?state=nomatch'],
  ['stats-team', '/clubhouse-preview/stats?state=earlyfilter'],
  ['stats-team', '/clubhouse-preview/stats?state=nines'],
  ['stats-team', '/clubhouse-preview/stats?state=filtered', { wide: '.ch-sf__open', phone: '.ch-sf__open' }],
  ['stats-team', '/clubhouse-preview/stats', { wide: ['.ch-sf__open', '.ch-sf-sheet .ch-sf-sec:last-child .ch-pill:nth-child(2)'], phone: ['.ch-sf__open', '.ch-sf-sheet .ch-sf-sec:last-child .ch-pill:nth-child(3)'] }],
  ['stats-player', '/clubhouse-preview/player'],
  ['stats-player', '/clubhouse-preview/player?state=early'],
  ['stats-player', '/clubhouse-preview/player?state=self'],
  ['stats-player', '/clubhouse-preview/player?state=failed'],
  ['stats-player', '/clubhouse-preview/player?state=filtered'],
  ['stats-player', '/clubhouse-preview/player?state=nomatch'],
  ['stats-player', '/clubhouse-preview/player?state=nines'],
  ['stats-player', '/clubhouse-preview/player?state=filtered', { wide: '.ch-sf__open', phone: '.ch-sf__open' }],
  ['stats-player', '/clubhouse-preview/player', { wide: ['.ch-sf__open', '.ch-sf-sheet .ch-sf-sec:last-child .ch-pill:nth-child(2)'], phone: ['.ch-sf__open', '.ch-sf-sheet .ch-sf-sec:last-child .ch-pill:nth-child(3)'] }],
  ['stats-player', '/clubhouse-preview/player', { wide: '#tab-game' }],
  ['stats-player', '/clubhouse-preview/player', { wide: '#tab-rounds' }],
  ['stats-player', '/clubhouse-preview/player', { wide: '#tab-dev' }],
  // The phone shows one Game detail section at a time with More detail closed: open each section's detail.
  ['stats-player', '/clubhouse-preview/player', { phone: '.ch-shs-gc' }],
  ['stats-player', '/clubhouse-preview/player', { phone: '.ch-shs-dlink' }],
  ['calendar', '/clubhouse-preview/calendar'],
  ['calendar', '/clubhouse-preview/calendar?view=month'],
  ['calendar', '/clubhouse-preview/calendar?view=agenda'],
  ['calendar', '/clubhouse-preview/calendar?state=empty'],
  ['calendar', '/clubhouse-preview/calendar?state=failed'],
  ['calendar', '/clubhouse-preview/calendar?state=loading'],
  ['calendar', '/clubhouse-preview/calendar?new=1'],
  ['calendar', '/clubhouse-preview/calendar?event=e9'],
  ['calendar', '/clubhouse-preview/calendar?state=partial'],
  // P1-13: a full roster's classes under the desk week's events (Guilford's timetable).
  ['calendar', '/clubhouse-preview/calendar?state=dense'],
  ['calendar', '/clubhouse-preview/calendar-player'],
  ['messages', '/clubhouse-preview/messages'],
  ['messages', '/clubhouse-preview/messages?state=empty'],
  ['messages', '/clubhouse-preview/messages?state=failed'],
  ['messages', '/clubhouse-preview/messages?state=thread-failed'],
  ['messages', '/clubhouse-preview/messages?state=loading'],
  ['messages', '/clubhouse-preview/messages-player'],
  ['messages', '/clubhouse-preview/messages?state=announcement'],
  ['messages', '/clubhouse-preview/messages?state=ann-failed'],
  // The phone Messages board opens on the conversation list: open the first thread before its Details.
  ['messages', '/clubhouse-preview/messages', { wide: 'button[aria-label="Details"]', phone: ['.ch-msp-list .ch-ms-row', 'button[aria-label="Details"]'] }],
  ['messages', '/clubhouse-preview/messages?state=rail'],
  ['messages', '/clubhouse-preview/messages?state=rail', { wide: 'button[aria-label="New message"]', phone: 'button[aria-label="New message"]' }],
  ['messages', '/clubhouse-preview/messages?state=rail', { phone: ['button[aria-label="New message"]', '.ch-msp-new button:has-text("Announcement")'] }],
  ['messages', '/clubhouse-preview/messages-player?state=rail', { phone: 'button[aria-label="New message"]' }],
  ['messages', '/clubhouse-preview/messages?state=files-failed', { phone: ['.ch-msp-list .ch-ms-row', 'button[aria-label="Details"]'] }],
  ['messages', '/clubhouse-preview/messages', { phone: ['.ch-msp-list .ch-ms-row', 'button[aria-label="Details"]', '.ch-msp-details .ch-msp-tile:has-text("Add")'] }],
  ['settings', '/clubhouse-preview/settings'],
  ['settings', '/clubhouse-preview/settings?section=notifications'],
  ['settings', '/clubhouse-preview/settings?section=team'],
  ['settings', '/clubhouse-preview/settings?section=coachhelm'],
  ['settings', '/clubhouse-preview/settings?section=preferences'],
  ['settings', '/clubhouse-preview/settings?state=player&section=golf'],
  ['settings', '/clubhouse-preview/settings?state=failed'],
  ['settings', '/clubhouse-preview/settings?state=loading'],
  ['qualifiers', '/clubhouse-preview/qualifiers'],
  ['qualifiers', '/clubhouse-preview/qualifiers?state=empty'],
  ['qualifiers', '/clubhouse-preview/qualifiers?state=failed'],
  ['qualifiers', '/clubhouse-preview/qualifiers?state=partial'],
  ['qualifiers', '/clubhouse-preview/qualifiers?state=loading'],
  ['qualifiers', '/clubhouse-preview/qualifiers-player'],
  ['qualifiers', '/clubhouse-preview/qualifiers-player?state=empty'],
  ['qualifiers', '/clubhouse-preview/qualifier?q=live'],
  ['qualifiers', '/clubhouse-preview/qualifier?q=upcoming'],
  ['qualifiers', '/clubhouse-preview/qualifier?q=selected'],
  ['qualifiers', '/clubhouse-preview/qualifier?q=completed'],
  ['qualifiers', '/clubhouse-preview/qualifier?state=failed'],
  ['qualifiers', '/clubhouse-preview/qualifier?state=scores'],
  ['qualifiers', '/clubhouse-preview/qualifier?state=partial&q=selected'],
  ['qualifiers', '/clubhouse-preview/qualifier?state=loading'],
  ['qualifiers', '/clubhouse-preview/qualifier?q=live', { wide: 'button[aria-label^="Show"]', phone: 'button.ch-qfm-lb__row' }],
  ['qualifiers', '/clubhouse-preview/qualifier?q=live', { wide: '.ch-qf-head button:has-text("Close qualifier")' }],
  ['qualifiers', '/clubhouse-preview/qualifier-player?q=live'],
  ['qualifiers', '/clubhouse-preview/qualifier-player?q=selected'],
  ['qualifiers', '/clubhouse-preview/qualifier-new'],
  ['qualifiers', '/clubhouse-preview/qualifier-new?state=failed'],
  ['qualifiers', '/clubhouse-preview/qualifier-new?state=noroster'],
  ['qualifiers', '/clubhouse-preview/qualifier-new?state=loading'],
  ['qualifiers', '/clubhouse-preview/qualifier-new', { wide: 'button:has-text("Create qualifier")' }],
  ['qualifiers', '/clubhouse-preview/qualifier-new', { wide: 'button:has-text("Choose")' }],
  ['qualifiers', '/clubhouse-preview/qualifier-edit'],
  ['qualifiers', '/clubhouse-preview/qualifier-edit?state=courses'],
  ['hub', '/clubhouse-preview/hub'],
  ['hub', '/clubhouse-preview/hub?state=empty'],
  ['hub', '/clubhouse-preview/hub?state=failed'],
  ['hub', '/clubhouse-preview/hub?tab=travel'],
  ['hub', '/clubhouse-preview/hub?tab=docs'],
  ['hub', '/clubhouse-preview/hub?tab=tasks'],
  ['hub', '/clubhouse-preview/hub-player'],
  ['hub', '/clubhouse-preview/hub-player?state=empty'],
  ['rounds', '/clubhouse-preview/rounds'],
  ['rounds', '/clubhouse-preview/rounds?state=empty'],
  ['rounds', '/clubhouse-preview/rounds?state=failed'],
  // The coach's Team rounds and its states.
  ['rounds', '/clubhouse-preview/team-rounds'],
  ['rounds', '/clubhouse-preview/team-rounds?state=player'],
  ['rounds', '/clubhouse-preview/team-rounds?state=pnone'],
  ['rounds', '/clubhouse-preview/team-rounds?state=live'],
  ['rounds', '/clubhouse-preview/team-rounds?state=wd'],
  ['rounds', '/clubhouse-preview/team-rounds?state=one'],
  ['rounds', '/clubhouse-preview/team-rounds?state=practice'],
  ['rounds', '/clubhouse-preview/team-rounds?state=nomatch'],
  ['rounds', '/clubhouse-preview/team-rounds?state=stale'],
  ['rounds', '/clubhouse-preview/team-rounds?state=long'],
  ['rounds', '/clubhouse-preview/team-rounds?state=loading'],
  ['rounds', '/clubhouse-preview/team-rounds?state=error'],
  ['rounds', '/clubhouse-preview/team-rounds?state=empty'],
  ['rounds', '/clubhouse-preview/team-rounds?state=earlier'],
  ['rounds', '/clubhouse-preview/team-rounds?state=unscored'],
  ['rounds', '/clubhouse-preview/team-rounds?state=eventserror'],
  ['rounds', '/clubhouse-preview/team-rounds?state=rosterfailed'],
  ['rounds', '/clubhouse-preview/team-rounds?state=noroster'],
  ['rounds', '/clubhouse-preview/round'],
  ['rounds', '/clubhouse-preview/round?state=coach'],
  ['rounds', '/clubhouse-preview/round?state=coach&from=rounds'],
  ['rounds', '/clubhouse-preview/round?state=noshots'],
  ['rounds', '/clubhouse-preview/round?state=nosg'],
  ['rounds', '/clubhouse-preview/course-history'],
  ['rounds', '/clubhouse-preview/course-history?state=coach'],
  ['rounds', '/clubhouse-preview/round-recover'],
  ['rounds', '/clubhouse-preview/round-recover?state=empty'],
  ['rounds', '/clubhouse-preview/setup'],
  ['rounds', '/clubhouse-preview/setup?state=failcourses'],
  ['rounds', '/clubhouse-preview/setup?state=loading'],
  ['rounds', '/clubhouse-preview/track'],
  ['rounds', '/clubhouse-preview/track?state=putt'],
  ['rounds', '/clubhouse-preview/track?state=holed'],
  ['rounds', '/clubhouse-preview/track?state=card'],
  ['rounds', '/clubhouse-preview/entry?state=recovery'],
  ['rounds', '/clubhouse-preview/entry?state=conflict'],
  ['rounds', '/clubhouse-preview/entry?state=practice'],
  ['rounds', '/clubhouse-preview/entry?state=reload'],
  ['rounds', '/clubhouse-preview/entry?state=error'],
  ['classes', '/clubhouse-preview/classes'],
  ['classes', '/clubhouse-preview/classes?state=empty'],
  ['classes', '/clubhouse-preview/classes?state=failed'],
  ['classes', '/clubhouse-preview/classes?state=partial'],
  ['classes', '/clubhouse-preview/classes?state=noteam'],
  ['classes', '/clubhouse-preview/classes?state=loading'],
  ['live', '/clubhouse-preview/live'],
  ['live', '/clubhouse-preview/live?state=empty'],
  ['live', '/clubhouse-preview/live?state=failed'],
  ['live', '/clubhouse-preview/home?live=busy'],
  // The coach's Team page (the drawn hole) and the player's Your week: the older boards are retired (owner, 2026-11-11).
  ['coachhelm', '/clubhouse-preview/coachhelm-team'],
  ['coachhelm', '/clubhouse-preview/coachhelm-team?state=early'],
  ['coachhelm', '/clubhouse-preview/coachhelm-team?state=empty'],
  ['coachhelm', '/clubhouse-preview/coachhelm-team?state=failed'],
  ['coachhelm', '/clubhouse-preview/coachhelm-team?state=noplayers'],
  ['coachhelm', '/clubhouse-preview/coachhelm-team?state=loading'],
  ['coachhelm', '/clubhouse-preview/coachhelm-player'],
  ['coachhelm', '/clubhouse-preview/coachhelm-player?state=empty'],
  ['coachhelm', '/clubhouse-preview/coachhelm-player?state=early'],
  ['coachhelm', '/clubhouse-preview/coachhelm-player?state=failed'],
  ['coachhelm', '/clubhouse-preview/coachhelm-player-file'],
  ['coachhelm', '/clubhouse-preview/coachhelm-player-file?state=failed'],
  ['recruiting', '/clubhouse-preview/recruiting'],
  ['recruiting', '/clubhouse-preview/recruiting?state=empty'],
  ['recruiting', '/clubhouse-preview/recruiting?state=nomatch'],
  ['recruiting', '/clubhouse-preview/recruiting?state=failed'],
  ['recruiting', '/clubhouse-preview/recruiting?state=loading'],
  ['recruiting', '/clubhouse-preview/recruiting?state=sparse'],
  ['recruiting', '/clubhouse-preview/recruiting?state=noteam'],
  ['recruiting', '/clubhouse-preview/recruiting?state=detail'],
  ['recruiting', '/clubhouse-preview/recruiting?state=add'],
  ['recruiting', '/clubhouse-preview/recruiting?state=edit'],
  ['recruiting', '/clubhouse-preview/recruiting?state=delete'],
  ['recruiting', '/clubhouse-preview/recruiting?state=docsfailed'],
  ['recruiting', '/clubhouse-preview/recruiting', { phone: '.ch-recm-sort' }],
  ['recruiting', '/clubhouse-preview/recruiting?state=detail', { phone: '.ch-recm-stagerow' }],
  // The front door (P015): sign in and its refusals, the reset form, the welcome, the gate screens and every sign-up
  // question. The hour is fixed so the sky (and the type over it) is the same on every run.
  ['auth', '/clubhouse-preview/auth?screen=signin&hour=12.5'],
  ['auth', '/clubhouse-preview/auth?screen=signin&fail=creds&hour=12.5'],
  ['auth', '/clubhouse-preview/auth?screen=signin&fail=network&hour=22'],
  ['auth', '/clubhouse-preview/auth?screen=signin&view=forgot&hour=12.5'],
  ['auth', '/clubhouse-preview/auth?screen=welcome&state=coach&hour=8.5'],
  ['auth', '/clubhouse-preview/auth?screen=welcome&state=failed&hour=22'],
  ['auth', '/clubhouse-preview/auth?screen=reset&state=form&hour=12.5'],
  ['auth', '/clubhouse-preview/auth?screen=reset&state=expired&hour=12.5'],
  ['auth', '/clubhouse-preview/auth?screen=join&state=partial&hour=12.5'],
  ['auth', '/clubhouse-preview/auth?screen=joinconfirm&state=confirm&hour=12.5'],
  ['auth', '/clubhouse-preview/auth?screen=staff&state=create&hour=12.5'],
  ['auth', '/clubhouse-preview/auth?screen=pending&state=waiting&hour=12.5'],
  ['auth', '/clubhouse-preview/auth?screen=demo&state=form&hour=12.5'],
  ['onboard', '/clubhouse-preview/onboard?step=intro&hour=12.5'],
  ['onboard', '/clubhouse-preview/onboard?step=code&hour=12.5'],
  ['onboard', '/clubhouse-preview/onboard?step=name&hour=12.5'],
  ['onboard', '/clubhouse-preview/onboard?step=grad&hour=12.5'],
  ['onboard', '/clubhouse-preview/onboard?step=account&hour=12.5'],
  ['onboard', '/clubhouse-preview/onboard?step=account&sim=exists&hour=12.5'],
  ['onboard', '/clubhouse-preview/onboard?step=game&hour=12.5'],
  ['onboard', '/clubhouse-preview/onboard?step=photo&hour=12.5'],
  ['onboard', '/clubhouse-preview/onboard?step=done&hour=12.5'],
  ['onboard', '/clubhouse-preview/onboard?step=done&who=joinfail&hour=12.5'],
  ['onboard', '/clubhouse-preview/onboard?step=staffdone&hour=12.5'],
  ['onboard', '/clubhouse-preview/onboard?step=rwho&hour=12.5'],
  ['onboard', '/clubhouse-preview/onboard?step=rdetails&hour=12.5'],
  ['onboard', '/clubhouse-preview/onboard?step=sent&hour=12.5'],
  ['onboard', '/clubhouse-preview/onboard?step=cprogram&hour=12.5'],
  ['onboard', '/clubhouse-preview/onboard?step=cprofile&hour=12.5'],
  ['onboard', '/clubhouse-preview/onboard?step=cdone&hour=12.5'],
];

/**
 * Known violations waiting on an owner decision, each with its reason. A known
 * violation is still printed; it just doesn't fail the run. Keep this short.
 */
const KNOWN = [
  {
    page: 'calendar',
    width: 390,
    rule: 'target-size',
    reason: 'The 7-day week at 390px squeezes overlapping events; the phone Calendar waits for its approved phone spec (docs/clubhouse/phone/).',
  },
];
const isKnown = (page, width, rule) => KNOWN.some((k) => k.page === page && k.width === width && k.rule === rule);

/** Validate the entire request before launching any browser. */
export function scanOptions(env = process.env, only = []) {
  const list = (name, fallback, allowed) => {
    const values = (env[name] ?? fallback).split(',').map((value) => value.trim());
    if (values.some((value) => !value || (allowed && !allowed.includes(value)))) {
      throw new Error(`${name} must contain ${allowed?.join(', ') ?? 'positive integer dimensions'}`);
    }
    return [...new Set(values)];
  };
  const dimensions = (name, fallback) => list(name, fallback).map((value) => {
    if (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > 10000) {
      throw new Error(`${name} must contain integer dimensions between 1 and 10000`);
    }
    return Number(value);
  });
  const names = new Set(CH_A11Y_PAGES.map(([name]) => name));
  const unknown = only.filter((name) => !names.has(name));
  if (unknown.length) throw new Error(`Unknown Clubhouse pages: ${unknown.join(', ')}. Available: ${[...names].join(', ')}`);
  const pages = only.length ? CH_A11Y_PAGES.filter(([name]) => only.includes(name)) : CH_A11Y_PAGES;
  if (!pages.length) throw new Error('No Clubhouse pages selected');
  const engines = list('CH_ENGINES', 'chromium', ['chromium', 'webkit', 'firefox']);
  const motions = list('CH_MOTION', 'reduce', ['reduce', 'no-preference']);
  const widths = dimensions('CH_WIDTHS', '1280,390');
  const heights = env.CH_HEIGHTS === undefined ? null : dimensions('CH_HEIGHTS', '844');
  const schemes = list('CH_SCHEME', 'light', ['light', 'dark']);
  return { pages, engines, motions, widths, heights, schemes };
}

async function main() {
  const { pages, engines, motions, widths, heights, schemes } = scanOptions(process.env, process.argv.slice(2));
  const browsers = await import('playwright');
  const { default: AxeBuilder } = await import('@axe-core/playwright');
  let failed = 0;
  let scanned = 0;
  for (const engine of engines) {
    const browser = await browsers[engine].launch();
    try {
    for (const scheme of schemes) for (const motion of motions) for (const width of widths) for (const height of heights ?? [width < 600 ? 844 : 800]) {
    const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: motion, colorScheme: scheme });
    if (scheme === 'dark') {
      await ctx.addInitScript(() => {
        const pin = () => { if (document.documentElement.dataset.fwTheme !== 'dark') document.documentElement.dataset.fwTheme = 'dark'; };
        pin();
        new MutationObserver(pin).observe(document.documentElement, { attributes: true, attributeFilter: ['data-fw-theme'] });
      });
    }
    try {
    for (const [page, path, open] of pages) {
      const tab = await ctx.newPage();
      let response = await tab.goto(BASE + path, { waitUntil: 'networkidle', timeout: 240_000 });
      // A dev server's first render of a route can fail while it compiles (a 500 that a reload clears): one retry.
      if (!response?.ok()) response = await tab.goto(BASE + path, { waitUntil: 'networkidle', timeout: 240_000 });
      // ?state=crash throws on purpose, so its 500 is the error page this row is here to scan.
      if (!response?.ok() && !path.endsWith('state=crash')) throw new Error(`Preview unavailable: ${path} (${response?.status() ?? 'no response'}). Use next dev; production previews return 404.`);
      const opener = open?.[width < 600 ? 'phone' : 'wide'];
      if (open && !opener) {
        await tab.close();
        continue;
      }
      // Only the Clubhouse tree: the dev overlay and Next's portal are not ours.
      const label = `${engine} ${scheme} ${motion} ${page.padEnd(12)} ${width}x${height} ${path}${opener ? ` (opened ${[opener].flat().join(' > ')})` : ''}`;
      // Wait for the page to be interactive before tapping anything: a tap before hydration does nothing, so the next
      // step never appears and the scan reported "could not tap" for pages that were fine (run 39617783087: three
      // misses, the same pages scanning fine at other sizes). The shell marks .ch-root[data-hydrated] once it has
      // hydrated; a control that is really missing still fails.
      let stuck = null;
      if (opener) {
        try {
          await tab.waitForSelector('.ch-root[data-hydrated]', { timeout: 60_000 });
        } catch {
          stuck = '.ch-root[data-hydrated] (the page never became interactive)';
        }
      }
      for (const step of stuck ? [] : [opener ?? []].flat()) {
        try {
          await tab.click(step, { timeout: 10_000 });
        } catch (e) {
          // Say why: a covered, detached or missing target reads differently, and the reason was thrown away.
          console.log(`     could not tap ${step}: ${String(e?.message ?? e).split('\n')[0]}`);
          stuck = step;
          break;
        }
        await tab.waitForTimeout(400);
      }
      if (stuck) {
        failed++;
        console.log(`FAIL ${label}\n     could not tap ${stuck}`);
        await tab.close();
        continue;
      }
      if (!opener) await tab.waitForTimeout(400);
      let res;
      try {
        res = await new AxeBuilder({ page: tab })
          .include('.ch-root')
          // Off in axe by default: a spoken name has to hold the words drawn on the control.
          .options({ rules: { 'label-content-name-mismatch': { enabled: true } } })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
          .analyze();
      } catch (e) {
        failed++;
        console.log(`FAIL ${label}\n     did not render a Clubhouse page: ${String(e.message).split('\n')[0]}`);
        await tab.close();
        continue;
      }
      scanned++;
      // A phone page must never scroll sideways.
      if (width < 600) {
        const wide = await tab.evaluate(() => document.documentElement.scrollWidth);
        if (wide > width) {
          failed++;
          console.log(`FAIL ${label}\n     scrolls sideways: ${wide}px wide at ${width}px`);
        }
      }
      const blocking = res.violations.filter((v) => !isKnown(page, width, v.id));
      if (res.violations.length === 0) console.log(`ok   ${label}`);
      else {
        if (blocking.length) failed++;
        console.log(`${blocking.length ? 'FAIL' : 'known'} ${label}`);
        for (const v of res.violations) {
          if (isKnown(page, width, v.id)) {
            console.log(`     ${v.id} (known): ${KNOWN.find((k) => k.page === page && k.rule === v.id).reason}`);
            continue;
          }
          console.log(`     ${v.id} (${v.impact}): ${v.help}`);
          for (const n of v.nodes.slice(0, 4)) console.log(`       ${n.target.join(' ')}  ${n.failureSummary?.split('\n')[1]?.trim() ?? ''}`);
          if (v.nodes.length > 4) console.log(`       …and ${v.nodes.length - 4} more`);
        }
      }
      // Advisory pass over the whole document: page-level rules the .ch-root scan cannot see (meta-viewport blocking
      // pinch-zoom, landmarks, one main heading), axe's best-practice rules and its experimental ones
      // (css-orientation-lock). Printed as warnings; they never fail the run.
      const seen = new Set(res.violations.map((v) => v.id));
      const advisory = await new AxeBuilder({ page: tab })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice', 'experimental'])
        .analyze()
        .catch(() => null);
      for (const v of advisory?.violations ?? []) {
        if (!seen.has(v.id)) console.log(`     warn ${v.id} (${v.impact}, ${v.nodes.length} node${v.nodes.length === 1 ? '' : 's'}): ${v.help}`);
      }
      await tab.close();
    }
    } finally { await ctx.close(); }
    }
    } finally { await browser.close(); }
  }
  if (!scanned) throw new Error('No Clubhouse pages were scanned');
  console.log(failed ? `\nclubhouse:a11y: ${failed} page(s) with violations` : `\nclubhouse:a11y clean: ${scanned} page(s)`);
  process.exit(failed ? 1 : 0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => { console.error(`clubhouse:a11y: ${error.message}`); process.exitCode = 1; });
}
