import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import postcss from 'postcss';
import { describe, expect, it } from 'vitest';

/**
 * Depth is one card and one feature card (owner: "lit faces, soft contact and ambient shadows, restrained";
 * design/handoff/depth.css is the reference). Two card shadows under one name put two kinds of card on one page (design
 * review, 10 Nov 2026), so every card name reads the one recipe and no shared rule writes another.
 */
const read = (...p: string[]) => readFileSync(join(process.cwd(), ...p), 'utf8');
const tokens = read('src/clubhouse/styles/tokens.css');
const flat = (v: string) => v.replace(/\s+/g, ' ').trim();
/** Every declaration of a custom property in tokens.css, in order. */
const decls = (name: string): string[] => {
  const out: string[] = [];
  postcss.parse(tokens).walkDecls(name, (d) => {
    if ((d.parent as postcss.Rule).selector?.includes("data-ch-role='coach'")) return;
    out.push(flat(d.value));
  });
  return out;
};
/** A shadow layer as "y blur spread alpha", whatever its x offset and colour syntax. */
const drops = (shadow: string) =>
  postcss.list
    .comma(shadow)
    .filter((l) => !/\binset\b/.test(l) && !/0 0 0 1px/.test(l))
    .map((l) => {
      const alpha = l.match(/\/\s*\.?([\d.]+)\s*\)/)?.[0].replace(/[^\d.]/g, '') ?? '';
      const geometry = l.replace(/(?:rgba?|var|calc)\((?:[^()]|\([^()]*\))*\)/g, ' ').match(/-?[\d.]+px/g) ?? [];
      return `${geometry.slice(-3).join(' ')} ${Number(alpha.startsWith('.') ? `0${alpha}` : alpha)}`;
    });

describe('the one card', () => {
  it('gives coach cards one fine edge and one soft shadow in each theme, with no hard lower lip', () => {
    const variants: string[] = [];
    postcss.parse(tokens).walkDecls('--ch-elevation-card', (d) => {
      if ((d.parent as postcss.Rule).selector.includes("data-ch-role='coach'")) {
        expect(d.value).toContain('0 0 0 1px var(--ch-card-ring)');
        expect(postcss.list.comma(d.value)).toHaveLength(2);
        variants.push(...drops(d.value));
      }
    });
    expect(variants).toEqual(['3px 8px -3px 0.15', '2px 5px -2px 0.2']);
  });

  it('is defined once by day and once at night, and every card name reads it', () => {
    expect(decls('--ch-elevation-card')).toHaveLength(2);
    for (const alias of ['--ch-card-shadow', '--ch-card-shadow-flat', '--ch-crh-card-shadow', '--ch-elevation-reading', '--ch-elevation-lifted']) {
      expect(decls(alias), alias).toEqual(['var(--ch-elevation-card)']);
    }
  });

  it('is the low-sun card: a lit top, a ring, a 5px edge below and one fall, by day and at night (RD-011 "Name plate")', () => {
    const [day, night] = decls('--ch-elevation-card');
    expect(day).toBe('inset 0 1.5px 0 #fff, 0 0 0 1px #8f8b81, 0 7px 0 1px #837f75, 0 10px 14px -4px rgb(28 25 18 / 0.28), 0 22px 32px -12px rgb(28 25 18 / 0.42)');
    expect(night).toBe('inset 0 1.5px 0 rgb(255 255 255 / 0.1), 0 0 0 1px #0a0d0b, 0 7px 0 1px #060807, 0 10px 14px -4px rgb(0 0 0 / 0.55), 0 22px 32px -10px #000');
    // Pressed, the face sinks 4px and the edge shortens to 1px, so the bottom line stays where it was.
    for (const pressed of decls('--ch-elevation-card-pressed')) expect(pressed).toContain('0 3px 0 1px ');
  });

  it('keeps the two soft layers for what is not a card (audit spec S1.5; depth pass, Nick 27 Nov 2026)', () => {
    const [day, night] = decls('--ch-elevation-soft');
    expect(day).toBe('0 0 0 1px var(--ch-card-ring), 0 1px 2px rgb(28 25 18 / 0.07), 0 6px 16px -6px rgb(28 25 18 / 0.14)');
    expect(night).toBe('0 0 0 1px var(--ch-card-ring), 0 1px 2px rgb(0 0 0 / 0.28), 0 6px 16px -6px rgb(0 0 0 / 0.44)');
    expect(`${day} ${night}`).not.toMatch(/inset|--ch-light-(rim|drift)/);
  });

  it('keeps raised a clear step above the card, by day and at night', () => {
    const alpha = (shadow: string) => Math.max(...drops(shadow).map((d) => Number(d.split(' ').pop())));
    const reach = (shadow: string) => Math.max(...drops(shadow).map((d) => Number(d.split(' ')[1]!.replace('px', ''))));
    const cards = decls('--ch-elevation-card');
    const raised = decls('--ch-elevation-raised');
    expect(raised).toHaveLength(2);
    raised.forEach((r, i) => {
      expect(alpha(r), `theme ${i}`).toBeGreaterThan(alpha(cards[i]!));
      expect(reach(r), `theme ${i}`).toBeGreaterThan(reach(cards[i]!));
      expect(drops(r), `theme ${i}`).toHaveLength(2);
    });
  });

  it('casts the soft drops with no ring or lit edge on a dark or branded surface, by day and at night', () => {
    const casts = decls('--ch-elevation-cast');
    const cards = decls('--ch-elevation-soft');
    expect(casts).toHaveLength(2);
    casts.forEach((cast, i) => {
      expect(drops(cast)).toEqual(drops(cards[i]!));
      expect(cast).not.toMatch(/inset|0 0 0 1px/);
    });
  });

  it("edges a tinted icon well with the card's own ring, inset (depth pass, 27 Nov 2026)", () => {
    expect(decls('--ch-icon-well-edge')).toEqual(['inset 0 0 0 1px var(--ch-card-ring)']);
    const shell = read('src/clubhouse/styles/shell.css');
    for (const sel of ['.ch-more__ic', '.ch-tsw__ic']) {
      let edge: string | undefined;
      postcss.parse(shell).walkRules((r) => {
        if (r.selector === sel && r.parent?.type === 'root') r.walkDecls('box-shadow', (d) => void (edge = d.value));
      });
      expect(edge, sel).toBe('var(--ch-icon-well-edge)');
    }
  });

  it('is the only depth a shared Surface rule sets', () => {
    for (const file of ['ui.css', 'shell.css', 'base.css', 'controls.css']) {
      postcss.parse(read('src/clubhouse/styles', file)).walkRules(/\.ch-surface(?![\w-]*__)/, (rule) => {
        rule.walkDecls('box-shadow', (d) => {
          const feature = rule.selector.includes('.ch-surface--feature') && d.value === 'var(--ch-elevation-card-feature)';
          const sunk = rule.selector.includes('[data-ch-pressed]') && d.value === 'var(--ch-elevation-card-pressed)';
          // A card with a green title band keeps the same card depth, with a dark green lip (Nick, 24 Dec 2026).
          const banded = rule.selector.includes(':has(') && d.value === 'var(--ch-elevation-card-banded)';
          const ok = banded || feature || sunk || d.value === 'var(--ch-elevation-card)' || d.value === 'var(--ch-card-shadow)' || (rule.selector.includes('.ch-surface--flat') && /^0 0 0 1px var\(--ch-border-subtle\)$/.test(d.value));
          expect(ok, `${file}: ${rule.selector} { box-shadow: ${d.value} }`).toBe(true);
        });
      });
    }
  });
});

describe('the one feature card', () => {
  it('is flat: no radial light, by day or at night (DESIGN_LANGUAGE 4 and 9, SHARED-2)', () => {
    // One forest in both themes (RD-011); --ch-green-700 turns light at night, so it is not read here.
    expect(decls('--ch-feature-bg')).toEqual(['#0f4a2f']);
    for (const file of ['ui.css', 'shell.css', 'base.css', 'controls.css']) {
      postcss.parse(read('src/clubhouse/styles', file)).walkDecls('--ch-feature-bg', (d) => {
        throw new Error(`${file} overrides --ch-feature-bg: ${d.value}`);
      });
    }
  });

  it('sits on the card elevation, one of the three (MOTION-AND-VISUAL 4.6): no green cast of its own, by day or at night', () => {
    expect(decls('--ch-feature-shadow')).toEqual(['var(--ch-elevation-feature)']);
    expect(decls('--ch-elevation-feature')).toEqual(['var(--ch-elevation-card)']);
  });
});
