import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import postcss from 'postcss';
import { describe, expect, it } from 'vitest';

/**
 * Player statistics' figures in both themes (31 Dec 2026): the big figures and the round scores took `--ch-player-key`, the deep green
 * of a plate, which has no night value, and the best round's score kept a cream ink on a fill that turns pale mint at night.
 * Each ink and its ground are resolved here from the tokens and measured.
 */
const sheet = (f: string) => postcss.parse(readFileSync(join(process.cwd(), 'src/clubhouse/styles', f), 'utf8'));
const TOKENS = sheet('tokens.css');
const STATS = sheet('stats-redesign.css');

type Theme = 'light' | 'dark';
/** A token's value in a theme: the first unconditional rule that sets it by day, and at night the dark rule's when it has one. */
function token(name: string, theme: Theme): string {
  const found: Partial<Record<Theme, string>> = {};
  TOKENS.walkDecls(name, (d) => {
    const rule = d.parent as postcss.Rule;
    if (rule.parent?.type === 'root') found[rule.selector.includes("data-fw-theme='dark'") ? 'dark' : 'light'] ??= d.value;
  });
  const v = (theme === 'dark' ? found.dark : undefined) ?? found.light;
  if (!v) throw new Error(`no value for ${name}`);
  return v;
}
/** The player's page and its cards point these names at others (stats-redesign.css). */
const SCOPE: Record<string, string> = { '--ch-shs-s-card': '--ch-player-paper', '--ch-shs-s-gain-fill': '--ch-chart-gain-fill' };
function hex(value: string, theme: Theme): string {
  const v = value.trim();
  if (/^#[0-9a-f]{6}$/i.test(v)) return v;
  const name = /^var\((--[\w-]+)\)$/.exec(v)?.[1];
  if (!name) throw new Error(`not a plain colour: ${v}`);
  return hex(SCOPE[name] ? `var(${SCOPE[name]})` : token(name, theme), theme);
}
function contrast(a: string, b: string): number {
  const lum = (h: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}
/** The value of `prop` in the one rule whose selector ends with `end`. */
function decl(end: string, prop: string): string {
  let value: string | undefined;
  STATS.walkRules((r) => {
    if (r.selectors.some((s) => s.endsWith(end))) r.each((d) => { if (d.type === 'decl' && d.prop === prop) value = d.value; });
  });
  if (!value) throw new Error(`${end} sets no ${prop}`);
  return value;
}

describe.each(['light', 'dark'] as const)('player statistics, %s', (theme) => {
  const ratio = (ink: string, ground: string) => contrast(hex(ink, theme), hex(ground, theme));
  it('the part cards’ big figures read on the paper', () => {
    expect(ratio(decl('.ch-shs-sum .ch-shs-kfr .ch-shs-bigv', 'color'), 'var(--ch-player-paper)')).toBeGreaterThanOrEqual(4.5);
  });
  it('a round’s score reads on its tile', () => {
    const score = '.ch-shs-rrow .ch-shs-score:not(.is-under)';
    expect(ratio(decl(score, 'color'), decl(score, 'background'))).toBeGreaterThanOrEqual(4.5);
  });
  it('the best round’s score reads on its fill', () => {
    const best = '.ch-shs-rstrip li.is-best';
    expect(ratio(decl(best, 'color'), decl(best, 'background'))).toBeGreaterThanOrEqual(4.5);
  });
});

it('no figure on the player page takes a plate’s ground as its ink on paper', () => {
  const bad: string[] = [];
  STATS.walkDecls('color', (d) => {
    const rule = d.parent as postcss.Rule;
    // The flat pill sits on --ch-player-soft, which is pale in both themes as well.
    if (d.value.includes('--ch-player-key') && !rule.selector.includes('.ch-shs-pill.is-flat')) bad.push(rule.selector);
  });
  expect(bad).toEqual([]);
});

it('a card whose rows run edge to edge keeps its title 16px in, whatever it lists', () => {
  // ui.css pulls every card title out by the card's own side padding; a flush card has none to pull through.
  let head: postcss.Rule | undefined;
  STATS.walkRules((r) => {
    if (r.selectors.includes(":is([data-ui='clubhouse'], #ch-look) .ch-shs-player .ch-shs-card.is-flushb > .ch-shs-ah")) head = r;
  });
  const got = Object.fromEntries((head?.nodes ?? []).flatMap((d) => (d.type === 'decl' ? [[d.prop, d.value]] : [])));
  expect(got).toMatchObject({ 'margin-inline': '0', 'padding-inline': 'var(--ch-space-4)' });
});
