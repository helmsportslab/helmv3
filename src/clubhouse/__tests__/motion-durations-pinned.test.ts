import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cascadeDelayMs, TEAM_CASCADE } from '../screens/rounds/team-motion';
import { CH_EASE_IOS, CH_EASE_OUT, CH_HERO_COUNT, CH_LINE_DRAW, CH_PALETTE_MS, CH_POP_BACK_MS, CH_PUSH_MS, CH_SPRING_SETTLE_MS, CH_STATS_LEDGER } from '../lib/motion';

/**
 * The live Clubhouse duration set, decided 2026-10-18 (complete-and-elevate pass, owner delegation): the code is
 * the truth, and `docs/clubhouse/DESIGN_RULES.md` (D-64) and `docs/clubhouse/CHECKLIST_TEMPLATE.md` say the same.
 * The 2026-10-12 note reported two competing duration sets; what had actually drifted was the rule text, which
 * still said skeletons wait 150ms while the code moved the wait into the page transition's 300ms hold (since
 * halved to 150ms and kept only for a crossfade: production audit 2026-11-15, S4.4). A change
 * here is a design decision: change the rules and the checklist in the same commit.
 */
const css = readFileSync(join(process.cwd(), 'src/clubhouse/styles/tokens.css'), 'utf8');

/** The first definition is the root one; reduced-motion and Animations-off overrides come later in the file. */
function token(name: string, source = css): string {
  const m = new RegExp(`--${name}:\\s*([^;]+);`).exec(source);
  if (!m) throw new Error(`--${name} is not defined`);
  return m[1]!.trim();
}

describe('Clubhouse motion durations (D-64 as built)', () => {
  it('the five D-64 values, the fade, the older names and the marks beat', () => {
    expect(['press', 'quick', 'standard', 'sheet', 'celebrate', 'fade', 'base', 'release', 'reveal'].map((s) => token(`ch-dur-${s}`))).toEqual(['180ms', '300ms', '525ms', '600ms', '750ms', '180ms', '300ms', '300ms', '525ms']);
    expect(token('ch-dur-marks')).toBe('360ms');
  });

  // Motion audit 2026-12-03, decisions 7 and 1: a tapped Back pops over 0.6 of the push, and the palette opens in at most
  // 100 ms. Off the six-step scale, so named, and mirrored in lib/motion.ts.
  it('the two named beats: the tap-Back pop on quick (300ms) and the palette open (100ms)', () => {
    expect(token('ch-dur-pop-back')).toBe('300ms');
    expect(CH_POP_BACK_MS).toBe(300);
    expect(CH_POP_BACK_MS).toBeLessThan(CH_PUSH_MS);
    expect(token('ch-dur-palette')).toBe('100ms');
    expect(CH_PALETTE_MS).toBe(100);
  });

  // F4 (motion audit 2026-12-03): two curves exist, the iOS curve and ease-out. The crossfade's old page left on ease-in, a
  // third curve that Article IX bans; every --ch-ease-* now names one of the two (or aliases one). The working dots' own
  // beat and the retiring in-out curve (the brand entrance and the quick chat's landing still read it; the ratchet holds
  // it) are the only others, and only fall.
  it('one curve: every easing token is it, the crossfade included; only the keyboard keeps the iOS curve', () => {
    const ios = `cubic-bezier(${CH_EASE_IOS.join(', ')})`;
    const out = `cubic-bezier(${CH_EASE_OUT.join(', ')})`;
    expect(token('ch-ease-vt-out')).toBe(out);
    expect(token('ch-ease-vt-in')).toBe(out);
    expect(token('ch-ease-vt-move')).toBe(ios);
    const others = new Set(['ch-ease-typing', 'ch-ease-io', 'ch-ease-keyboard']);
    const all = [...css.matchAll(/--(ch-ease[a-z-]*):\s*([^;]+);/g)].map(([, name, value]) => [name!, value!.trim()] as const);
    const third = all.filter(([name, value]) => !others.has(name) && ![ios, out, 'var(--ch-ease-ios)', 'var(--ch-ease-out)'].includes(value));
    expect(third).toEqual([]);
    expect(css).not.toContain('cubic-bezier(0.4, 0, 1, 1)');
  });

  // Production audit 2026-11-15 (S4.4, S4.8): no phone fade-through. A phone page change with motion on swaps, pushes or
  // pops on the live page; only the desktop crossfades (owner decision 3, OQ-14 / A10), 120ms out and 180ms in together.
  it('the desktop crossfade: 120ms out and 180ms in together, no gap; a crossfade onto a skeleton holds 150ms', () => {
    expect(token('ch-dur-vt-out')).toBe('120ms');
    expect(token('ch-dur-vt-in')).toBe('180ms');
    expect(token('ch-dur-vt-hold')).toBe('150ms');
    expect(css).not.toContain('--ch-dur-vt-gap');
    expect(css).not.toContain("@media (min-width: 821px) and ((min-height: 501px) or (pointer: fine)) {\n  html:has([data-ui='clubhouse']) {");
  });

  it('the push and the pop: standard in, quick back on the one curve, a third of parallax under a 0.075 dim (S4.1)', () => {
    expect(token('ch-ease-ios')).toBe('cubic-bezier(0.29, 0.51, 0.03, 1)');
    expect(token('ch-push-parallax')).toBe('-30%');
    expect(token('ch-push-dim')).toBe('rgb(0 0 0 / 0.075)');
    expect(css).not.toMatch(/--ch-(dur|ease)-vt-push|--ch-vt-parallax/);
  });

  it('the shared figure and the desk history fade ride the push and the crossfade, never their own timing', () => {
    const share = readFileSync(join(process.cwd(), 'src/clubhouse/lib/share-morph.ts'), 'utf8');
    const nav = readFileSync(join(process.cwd(), 'src/clubhouse/lib/nav-motion.ts'), 'utf8');
    // The ghost takes the push's own timing (520 ms on the iOS curve), handed in by playPush.
    expect(share).not.toMatch(/duration:\s*\d/);
    expect(nav).toMatch(/flyShare\(page, layer, timing,/);
    // The desk's history fade reads the view-transition tokens.
    expect(nav).toMatch(/--ch-dur-vt-out/);
    expect(nav).toMatch(/--ch-dur-vt-in/);
    expect(nav).toMatch(/--ch-dur-vt-fade/);
  });

  it('the Stats busy dim holds off 150ms (A11), named in the rules and the checklist', () => {
    expect(token('ch-dur-busy-delay')).toBe('150ms');
    for (const doc of ['docs/clubhouse/DESIGN_RULES.md', 'docs/clubhouse/CHECKLIST_TEMPLATE.md']) {
      expect(readFileSync(join(process.cwd(), doc), 'utf8'), doc).toMatch(/busy dim holds off 150 ms/);
    }
  });

  it('skeletons show at once, whole (the only wait is a crossfade\'s hold, not a skeleton delay)', () => {
    expect(css).not.toContain('--ch-skel-delay');
  });

  // Production audit 2026-11-15 (S3.1, MOT-08): CSS has no spring curves or spring durations; a one-shot entry rides the one
  // curve on a D-64 beat. The smooth spring runs in script only (what can be retargeted or thrown), and settles in 462ms.
  it('CSS has no spring durations; the script smooth spring is the sheet spring', () => {
    expect(css).not.toMatch(/--ch-dur-spring-[a-z]+:\s*[1-9]\d*ms;/);
    expect(css).not.toContain('linear(0, ');
    expect(CH_SPRING_SETTLE_MS).toBeGreaterThan(550);
    expect(CH_SPRING_SETTLE_MS).toBeLessThan(620);
  });

  it('the one loop: the working indicator on the working beat, 1.2s, its dots 160ms apart (MOTION-AND-VISUAL 3.1, 3.9)', () => {
    expect([token('ch-dur-typing'), token('ch-dur-typing-step')]).toEqual(['1200ms', '160ms']);
    for (const gone of ['ch-dur-shimmer', 'ch-dur-live', 'ch-dur-sweep', 'ch-dur-station-pulse']) expect(css, gone).not.toContain(`--${gone}:`);
  });

  it('Animations off zeroes every one of them', () => {
    const off = css.slice(css.indexOf("[data-motion='off']") >= 0 ? css.indexOf("[data-motion='off']") : css.indexOf('[data-motion="off"]'));
    for (const name of ['ch-dur-press', 'ch-dur-quick', 'ch-dur-base', 'ch-dur-release', 'ch-dur-marks', 'ch-dur-reveal', 'ch-dur-standard', 'ch-dur-sheet', 'ch-dur-celebrate', 'ch-dur-fade', 'ch-dur-menu', 'ch-dur-pop-back', 'ch-dur-palette', 'ch-dur-spring-smooth', 'ch-dur-typing', 'ch-dur-typing-step']) {
      expect(token(name, off), name).toBe('0ms');
    }
  });

  it('the rules and the checklist name the same set', () => {
    const rules = readFileSync(join(process.cwd(), 'docs/clubhouse/DESIGN_RULES.md'), 'utf8');
    const checklist = readFileSync(join(process.cwd(), 'docs/clubhouse/CHECKLIST_TEMPLATE.md'), 'utf8');
    for (const doc of [rules, checklist]) {
      expect(doc).toMatch(/120\s*ms out/);
      expect(doc).toMatch(/180\s*ms in/);
      expect(doc).toMatch(/back 150\s*ms/);
      expect(doc).toMatch(/525\s*ms on the one curve/);
      // E-2, E-6 and E-8 (audit 2026-11-19): the page pushed in takes no taps, a shared figure rides the push, and the
      // desk's Back and Forward crossfade as a tap does.
      expect(doc).toMatch(/taking no taps until it lands/);
      expect(doc).toMatch(/data-ch-share/);
      expect(doc).toMatch(/Back and Forward included/);
      expect(doc).toMatch(new RegExp(`${CH_SPRING_SETTLE_MS}\\s*ms`));
      expect(doc).not.toMatch(/fade(s)? through/i);
      expect(doc).not.toMatch(/wait 150\s*ms/i);
    }
  });

  // MO-7, 11, 12, 13, 15 and 16 (owner picks, 2026-12-03): the drill-ins and Home's motion. Change one only together with
  // the rules, the checklist and the code they name.
  it('the 2026-12-03 drill-in picks: the player page, the shared figure widened, Settings, Swap and the Players sort', () => {
    const rules = readFileSync(join(process.cwd(), 'docs/clubhouse/DESIGN_RULES.md'), 'utf8');
    const checklist = readFileSync(join(process.cwd(), 'docs/clubhouse/CHECKLIST_TEMPLATE.md'), 'utf8');
    for (const doc of [rules, checklist]) {
      expect(doc).toMatch(/pushed screen with `share`|pushed `PhoneScreen` with `share`/);
      expect(doc).toMatch(/data-ch-share-scope/);
    }
    expect(rules).toMatch(/a player's stats \(`\?player=`\) is a page of its own/);
    expect(rules).toMatch(/Settings section pushes and pops on the shell's push and pop/);
    expect(rules).toMatch(/`ui\/Swap` under Reduce Motion crossfades over 180 ms on ease-out/);
    expect(rules).toMatch(/slides only the players who changed place/);
    const src = (f: string) => readFileSync(join(process.cwd(), 'src/clubhouse', f), 'utf8');
    expect(src('ui/Swap.tsx')).toMatch(/if \(mode === 'fade'\) return FADE;/);
    expect(src('shell/PhoneScreen.tsx')).toMatch(/duration: CH_PUSH_MS, easing: CH_EASE_IOS_CSS/);
    expect(src('screens/settings/phone/SettingsPhone.tsx')).toMatch(/CH_PUSH_TWEEN/);
    expect(src('screens/settings/phone/SettingsPhone.tsx')).toMatch(/CH_POP_TWEEN/);
  });

  // Motion audit 2026-12-03 (section 8, doctrine edits 1 to 8, and the section 11 decisions). Change one only together with
  // the rules, the checklist and lib/motion.ts.
  it('the 2026-12-03 doctrine: the curve, the pop, the palette, earned change, the exceptions, haptics and the label', () => {
    const rules = readFileSync(join(process.cwd(), 'docs/clubhouse/DESIGN_RULES.md'), 'utf8');
    const checklist = readFileSync(join(process.cwd(), 'docs/clubhouse/CHECKLIST_TEMPLATE.md'), 'utf8');
    for (const doc of [rules, checklist]) {
      expect(doc).toMatch(/[Oo]ne\s+curve/);
      expect(doc).toMatch(/no ease-in anywhere/);
      expect(doc).toMatch(/tapped\s+Back pops over 300\s*ms/);
      expect(doc).toMatch(/browser's\s+Back/);
      expect(doc).toMatch(/back swipe finishes (?:from where it is )?in\s+at most 525 × \(1 − progress\)/);
      expect(doc).toMatch(/fast flick\s+carries\s+its\s+(?:release\s+)?speed\s+(?:into\s+the\s+finish|in)\s+and\s+ends\s+sooner/);
      expect(doc).not.toMatch(/over 520 × \(1 − progress\)/);
      expect(doc).toMatch(/never shorter than 35% of 525\s+\(about 184\s*ms\)/);
      expect(doc).not.toMatch(/when let go slowly/);
      expect(doc).toMatch(/palette opens in at most 100\s*ms/);
      expect(doc).toMatch(/closes in 180\s*ms/);
      expect(doc).toMatch(/300\s*ms on the one curve/);
      expect(doc).toMatch(/once per new value since the last view/);
      // MO-3 (owner pick, 2026-12-03): the Rounds season figures are named figures and roll after the new round rises.
      expect(doc).toMatch(/season figures (?:on Rounds|roll once)/);
      expect(doc).toMatch(/2 to\s+3 times \(180\s*ms up, 300\s*ms down/);
      expect(doc).toMatch(/one chip with no\s+layout shift and no second haptic/);
      expect(doc).toMatch(/once per app launch/);
      expect(doc).toMatch(/at most 1\.2\s*s/);
      expect(doc).toMatch(/ch-check-ink/);
      expect(doc).toMatch(/only on a real new event/);
      expect(doc).toMatch(/"Best score"/);
      expect(doc).toMatch(/bare impact is banned/);
      expect(doc).toMatch(/nothing on scroll, hover, navigation or a network drop/i);
      expect(doc).not.toMatch(/twelve-token vocabulary \(MOTION-AND-VISUAL 3\.2, on D-64's beats\): press/);
    }
    // The rules alone: springs reach CSS only from chSpringCurve, and the settle fallback is a helper, not a pinned number.
    expect(rules).toMatch(/Springs reach CSS only as sampled `linear\(\)` strings from `chSpringCurve`, and only where the engine accelerates them; stylesheets author no `linear\(\)`/);
    expect(rules).toMatch(/helper pending real-iPhone proof/);
    expect(rules).toMatch(/five `CH_SPRINGS` kinds/);
    expect(rules).toMatch(/auth course and onboarding keep their own loops/);
  });

  // The team Strokes ledger (owner's choice 2026-12-13, signed off 2026-12-14; docs/clubhouse/team-stats-ledger/MOTION.md). Its
  // count is allowed in LedgerHero and PillarWidget and nowhere else; change it only together with the rules and lib/motion.ts.
  it('the Strokes ledger exception: its timings, its rules entry, and a count in two named files only', () => {
    expect(CH_STATS_LEDGER).toEqual({
      cardStartMs: 60, cardStepMs: 40, cardMs: 460, cardRisePx: 10, figureStartMs: 120, figureMs: 520, lineStartMs: 180, lineMs: 520,
      barStartMs: 200, barStepMs: 40, barMs: 360, rowStartMs: 380, rowStepMs: 40, rowMs: 180,
      pinStartMs: 700, pinMs: 180, fadeMs: 180,
    });
    const rules = readFileSync(join(process.cwd(), 'docs/clubhouse/DESIGN_RULES.md'), 'utf8');
    expect(rules).toMatch(/A seventh \(owner's choice, 2026-12-13, signed off 2026-12-14/);
    expect(rules).toMatch(/under Reduce Motion one 180 ms fade of the body, under Animations off the final frame/);
    // Read from the check's source, not imported: the check script's own imports would pull scripts/ into the app's graph.
    const check = readFileSync(join(process.cwd(), 'scripts/clubhouse/check.mjs'), 'utf8');
    const set = /const COUNT_UP_EXCEPTIONS = new Set\(\[([\s\S]*?)\]\);/.exec(check)?.[1] ?? '';
    const COUNT_UP_EXCEPTIONS = [...set.matchAll(/^\s*'([^']+)',?$/gm)].map((m) => m[1]);
    expect([...COUNT_UP_EXCEPTIONS].sort()).toEqual([
      'src/clubhouse/lib/hero-count.ts',
      'src/clubhouse/screens/hub/next/HubFigure.tsx',
      'src/clubhouse/screens/stats/ledger/LedgerHero.tsx',
      'src/clubhouse/screens/stats/ledger/PillarWidget.tsx',
      'src/clubhouse/shell/SectionMenu.tsx',
    ]);
  });
  // The owner's premium pass (Nick, 2026-12-16: "Alright let's get all the premium shit in there"; DESIGN_RULES.md, the
  // eighth exception): the hero figures' first-view count, the trend lines' draw-in, the 0.98 card press and the glass's
  // specular edge. Change a value only together with the rules and lib/motion.ts.
  it('the premium pass: its timings, its rules entry and its token', () => {
    expect(CH_HERO_COUNT).toEqual({ startMs: 120, ms: 520, floorShare: 0.9, floorFrom: 20 });
    expect(CH_LINE_DRAW).toEqual({ startMs: 120, ms: 520, dotMs: 180 });
    // On the scale: the count and the draw run the reveal beat, a point fades in over the quick beat.
    expect(CH_HERO_COUNT.ms).toBe(520);
    expect(CH_LINE_DRAW.dotMs).toBe(180);
    const rules = readFileSync(join(process.cwd(), 'docs/clubhouse/DESIGN_RULES.md'), 'utf8');
    expect(rules).toMatch(/An eighth \(owner, 2026-12-16\)/);
    expect(rules).toMatch(/from 120 ms over 520 ms on\s+the iOS curve, ending exactly on the figure/);
    expect(rules).toMatch(/scales to 0\.98 under the finger/);
    const tokens = readFileSync(join(process.cwd(), 'src/clubhouse/styles/tokens.css'), 'utf8');
    expect(tokens).toMatch(/--ch-glass-specular: inset 0 1px 0 rgb\(255 255 255 \/ 0\.55\);/);
    expect(tokens).toMatch(/--ch-glass-specular: inset 0 1px 0 rgb\(255 255 255 \/ 0\.07\);/);
    // Off under Reduce Transparency: the media query (light and dark) and the native bridge's attribute.
    expect(tokens.match(/--ch-glass-specular: 0 0 0 0 transparent;/g)).toHaveLength(3);
    expect(tokens).toMatch(/--ch-elevation-sheet: var\(--ch-glass-specular\), var\(--ch-elevation-raised\);/);
    expect(tokens).toMatch(/--ch-crh-sheet-shadow: var\(--ch-glass-specular\), /);
  });
  // The Team rounds exception (owner, Nick, 2026-12-17; RD-004): the entrance's step, cap and its rules entry, and the figures'
  // count on the same HeroCount timings. A change here is a change to DESIGN_RULES (the ninth exception) and screens/rounds/team-motion.ts.
  it('the Team rounds exception: its cascade timings and its rules entry', () => {
    expect(TEAM_CASCADE).toEqual({ stepMs: 40, capMs: 200 });
    expect([0, 1, 2, 5, 9].map(cascadeDelayMs)).toEqual([0, 40, 80, 200, 200]);
    expect(token('ch-dur-marks')).toBe('360ms');
    const rules = readFileSync(join(process.cwd(), 'docs/clubhouse/DESIGN_RULES.md'), 'utf8');
    expect(rules).toMatch(/A ninth \(owner, Nick, 2026-12-17; RD-004 Team rounds/);
    expect(rules).toMatch(/40\s+ms\s+apart,\s+the\s+delay\s+capped\s+at\s+200\s+ms/);
    expect(rules).toMatch(/one\s+180\s+ms\s+opacity\s+fade,\s+`CH_FADE_MS`,\s+no\s+transform,\s+no\s+delay/);
  });
});
