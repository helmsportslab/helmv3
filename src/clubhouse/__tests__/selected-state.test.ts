import { readFileSync } from 'node:fs';
import { relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ratchet, ROOT, walk, type Hit } from './_scan';

/**
 * CONS-22: the selected state is a few tokens. A rule for something chosen (pressed, selected, current, `.is-on`,
 * `.is-selected`) paints its background with --ch-selected-bg, --ch-selected-pill-bg, --ch-selected-strong (a solid plate),
 * --ch-bg-selected, the chosen segment's --ch-seg-on-bg, or the action fill and its wash (--ch-action,
 * --ch-action-well, RD-011). The files below still paint their own; their counts may only fall.
 */
const SELECTED = /\[aria-pressed='true'\]|\[aria-selected='true'\]|\.is-selected\b|\.is-on\b|\[aria-current/;
const TOKEN = /^var\(--ch-(selected-bg|selected-pill-bg|selected-strong|selected-tint|selected-tint-hover|bg-selected|seg-on-bg|action|action-well)\)$/;

function paints(): Hit[] {
  const out: Hit[] = [];
  for (const f of walk(ROOT, /\.css$/)) {
    const css = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const sel = m[1]!.trim();
      // A marker only inside :not(…) styles the unchosen thing (its hover or press), not the chosen one.
      if (!SELECTED.test(sel.replace(/:not\((?:[^()]|\([^()]*\))*\)/g, ''))) continue;
      const bg = /(?:^|;)\s*background(?:-color)?\s*:\s*([^;]+)/.exec(m[2]!)?.[1]?.trim();
      if (!bg || TOKEN.test(bg) || /^(none|transparent|inherit)$/.test(bg)) continue;
      out.push({ file: relative(ROOT, f), line: 0, text: `${sel} { background: ${bg} }` });
    }
  }
  return out;
}

const ALLOW_SELECTED_PAINT: Record<string, number> = {
  // 3, on the green band: the brass day and its mark, and the open player filter. Calendar approved design A (30 Dec 2026).
  // Fourth: the chosen day in brass on the iPhone's white week card (Nick, 1 Jan 2027: "They need more brass. They need more widgets and detail").
  'styles/calendar.css': 4,
  'styles/classes.css': 2,
  'styles/coachhelm-ask.css': 1,
  'styles/coachhelm-dive.css': 1,
  'styles/controls.css': 3,
  'styles/hub.css': 3,
  'styles/messages.css': 3,
  'styles/messages-details.css': 3,
  'styles/qualifiers.css': 1,
  'styles/recruiting.css': 3,
  'styles/rounds-setup.css': 2,
  'styles/settings.css': 6,
  'styles/shell.css': 5,
  'styles/stats.css': 3,
  'styles/ui.css': 1,
};

describe('one selected state (CONS-22)', () => {
  it('a chosen thing paints with the selected tokens', () => {
    const r = ratchet(paints(), ALLOW_SELECTED_PAINT);
    expect(r.over).toEqual([]);
    expect(r.stale).toEqual([]);
  });
});
