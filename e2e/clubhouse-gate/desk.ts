// Pure rules for the motion gate's desktop interaction checks (e2e/clubhouse-motion-gate.spec.ts; motion audit
// 2026-12-03, Lane 1), kept apart so they are unit tested without a browser (src/clubhouse/__tests__/motion-desk.test.ts).
//   - The search (the glass panel, docs/clubhouse/top-bar/MOTION.md): it opens in at most 320 ms (`--ch-gl-in`) and closes
//     in 110 ms (the press beat); no result row animates, as it opens, as you type or as it closes.
//   - A desktop history Back (E-8, F4): the page crossfade never runs on an ease-in. Two curves exist, the iOS curve and
//     ease-out, and both start fast.

/** One animation seen during a watch: when it appeared, what it is, and the tags its element earned. */
export type DeskRow = {
  at: number;
  tags: string[];
  kind: string;
  name: string;
  target: string;
  pseudo: string | null;
  duration: number | null;
  delay: number;
  easing: string;
};

/** A tag for the sampler: `self` when the animated element matches the selector, `inside` when it or an ancestor does. */
export type DeskTag = [tag: string, selector: string, how: 'self' | 'inside'];

/**
 * The search's own beats, pinned by the unit test. Since 13 Dec 2026 the search is the glass panel, which opens over 320 ms
 * (docs/clubhouse/top-bar/MOTION.md, `--ch-gl-in` in tokens.css) in place of the older palette's 100; it still closes in
 * the press beat (CH_DUR_MS.press).
 */
export const PALETTE_OPEN_MS = 320;
export const PALETTE_CLOSE_MS = 110;

/** A palette result row: cmdk's items and the palette's own rows. */
export const PALETTE_ROW = '.ch-cmd-item, .ch-cmd-row, [cmdk-item]';
/** What a desktop history Back fades: the live page, the copy of the page left, or a view transition's page pseudos. */
export const DESK_PAGE = '#ch-content, .ch-frame-fading';

/**
 * Defines `window.__chDesk.start(tags)` and `window.__chDesk.stop()`: every Animation that appears between them, once,
 * with its element's tags, its timing and its curve (the effect's own, or for a CSS keyframe animation the first
 * keyframe's). A string, so the spec injects it with page.evaluate.
 */
export const DESK_SAMPLER = `(() => {
  if (window.__chDesk) return;
  const state = { rows: [], seen: new WeakSet(), tags: [], t0: 0, on: false };
  const describe = (el) => {
    if (!el || el.nodeType !== 1) return String(el);
    const cls = (el.getAttribute('class') || '').trim().split(/\\s+/).filter(Boolean).slice(0, 2).map((c) => '.' + c).join('');
    return el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + cls;
  };
  const tick = () => {
    if (!state.on) return;
    for (const a of document.getAnimations()) {
      if (state.seen.has(a)) continue;
      state.seen.add(a);
      const effect = a.effect;
      const el = effect && effect.target;
      const timing = (effect && effect.getComputedTiming && effect.getComputedTiming()) || {};
      let frames = [];
      try { frames = (effect && effect.getKeyframes && effect.getKeyframes()) || []; } catch (e) { frames = []; }
      const own = (effect && effect.getTiming && effect.getTiming().easing) || 'linear';
      const kf = frames.find((f) => f.easing && f.easing !== 'linear');
      const tags = el && el.nodeType === 1
        ? state.tags.filter(([, sel, how]) => (how === 'self' ? el.matches(sel) : !!el.closest(sel))).map(([t]) => t)
        : [];
      state.rows.push({
        at: Math.round(performance.now() - state.t0),
        tags,
        kind: a.constructor.name,
        name: a.animationName || a.transitionProperty || a.id || '',
        target: describe(el),
        pseudo: (effect && effect.pseudoElement) || null,
        duration: typeof timing.duration === 'number' ? Math.round(timing.duration) : null,
        delay: Math.round(Number(timing.delay || 0)),
        easing: own !== 'linear' ? own : kf ? kf.easing : 'linear',
      });
    }
    requestAnimationFrame(tick);
  };
  window.__chDesk = {
    start(tags) {
      state.rows = [];
      state.seen = new WeakSet(document.getAnimations());
      state.tags = tags;
      state.t0 = performance.now();
      state.on = true;
      requestAnimationFrame(tick);
    },
    stop() {
      state.on = false;
      return state.rows;
    },
  };
})()`;

/** When a row has finished: its delay and its duration. */
const ends = (r: DeskRow) => r.delay + (r.duration ?? 0);
const label = (r: DeskRow) => `${r.target}${r.pseudo ?? ''} ${r.name || r.kind}`.trim();

/** One sentence per break across the palette's open, typing and close watches, sorted and deduplicated. */
export function judgePalette({ open, typed = [], close }: { open: DeskRow[]; typed?: DeskRow[]; close: DeskRow[] }): string[] {
  const out = new Set<string>();
  for (const r of open) {
    if (r.tags.includes('panel') && ends(r) > PALETTE_OPEN_MS) out.add(`palette: the panel opens over ${ends(r)} ms (${label(r)}), at most ${PALETTE_OPEN_MS}`);
  }
  for (const r of close) {
    if (r.tags.includes('panel') && ends(r) > PALETTE_CLOSE_MS) out.add(`palette: the panel closes over ${ends(r)} ms (${label(r)}), at most ${PALETTE_CLOSE_MS}`);
  }
  const phases: [string, DeskRow[]][] = [['as it opens', open], ['as you type', typed], ['as it closes', close]];
  for (const [when, rows] of phases) {
    for (const r of rows) if (r.tags.includes('row') && (r.duration ?? 0) > 1) out.add(`palette: a result row animates ${when} (${label(r)})`);
  }
  return [...out].sort();
}

/**
 * Whether a curve starts slow, the mark of an ease-in: `ease`, `ease-in`, `ease-in-out`, or a cubic-bezier whose
 * starting slope is under 1. The iOS curve starts at 2.25 and ease-out at 4.5; `linear`, a sampled `linear()` spring and
 * steps are not ease-ins.
 */
export function startsSlow(easing: string): boolean {
  const e = easing.trim().toLowerCase();
  if (e === 'ease' || e === 'ease-in' || e === 'ease-in-out') return true;
  const m = /^cubic-bezier\(\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*\)$/.exec(e);
  if (!m) return false;
  const [x1, y1, x2, y2] = m.slice(1).map(Number) as [number, number, number, number];
  // The starting tangent points at the first control point, or at the second when the first sits on the origin.
  const [x, y] = x1 === 0 && y1 === 0 ? [x2, y2] : [x1, y1];
  if (x === 0) return y <= 0;
  return y / x < 1;
}

/** A desktop history Back: every page-crossfade animation it draws must start fast (no ease-in). */
export function judgeBack(rows: DeskRow[]): string[] {
  const out = new Set<string>();
  for (const r of rows) {
    const page = r.tags.includes('page') || (r.pseudo ?? '').includes('(ch-page)');
    if (page && (r.duration ?? 0) > 1 && startsSlow(r.easing)) out.add(`back: ${label(r)} runs on ${r.easing}, an ease-in`);
  }
  return [...out].sort();
}

/** The page-crossfade rows of a Back watch, so the spec can tell a Back that drew nothing from one that passed. */
export function backPageRows(rows: DeskRow[]): DeskRow[] {
  return rows.filter((r) => r.tags.includes('page') || (r.pseudo ?? '').includes('(ch-page)'));
}
