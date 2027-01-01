import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { render } from '@testing-library/react';
import { Flag } from 'lucide-react';
import postcss from 'postcss';
import { describe, expect, it } from 'vitest';
import { BrassSeat, DateSeat, Meter, Spark, StatFigure } from '../ui/Brass';
import { Tile, TileLoading } from '../ui/Tile';
import { tokenHex, type Theme } from './_tokens';

/**
 * The shared brass parts (Nick, 31 Dec 2026: "They need more brass"). Two lines are held here: brass reads wherever it
 * is used, and nothing it adds can reach a screen that did not ask for it (shot entry stays as it is).
 */
const root = join(__dirname, '..');

type Rgb = [number, number, number];
const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
const lum = (c: Rgb) => {
  const [r, g, b] = c.map((v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [lum(rgb(a)), lum(rgb(b))].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};

const THEMES: Theme[] = ['light', 'dark'];
/** The two ends of the green band, and the darkest stop of the brass foil. */
const GREENS = ['#155a39', '#0f4a2f'];
const FOIL_DEEP = '#c7a45d';

describe('brass reads in both themes', () => {
  it.each(THEMES)('%s: words and marks on a card', (theme) => {
    const card = tokenHex('--ch-card-bg', theme);
    expect(contrast(tokenHex('--ch-brass-ink', theme), card)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(tokenHex('--ch-brass-mark', theme), card)).toBeGreaterThanOrEqual(3);
  });

  it('words on the brass fill, and brass words on green', () => {
    for (const fill of [tokenHex('--ch-brass', 'light'), FOIL_DEEP]) {
      expect(contrast(tokenHex('--ch-brass-on', 'light'), fill)).toBeGreaterThanOrEqual(4.5);
    }
    for (const theme of THEMES) expect(contrast(tokenHex('--ch-brass-on', 'light'), tokenHex('--ch-brass-mark', theme))).toBeGreaterThanOrEqual(4.5);
    for (const green of GREENS) expect(contrast(tokenHex('--ch-brass-bright', 'light'), green)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(tokenHex('--ch-brass-ink', 'light'), tokenHex('--ch-brass-wash', 'light'))).toBeGreaterThanOrEqual(4.5);
  });
});

describe('on a green surface', () => {
  const css = postcss.parse(readFileSync(join(root, 'styles/brass.css'), 'utf8'));
  const on = (cls: string, prop: string) => {
    let value: string | undefined;
    css.walkRules((rule) => {
      if (rule.selector !== `[data-ui='clubhouse'] .ch-br-green${cls}`) return;
      rule.walkDecls(prop, (d) => {
        value = d.value;
      });
    });
    return value?.match(/^var\((--ch-[a-z0-9-]+)\)$/)?.[1];
  };
  const greens = (theme: Theme) => [...GREENS, tokenHex('--ch-feature-solid', theme)];

  it.each(THEMES)('%s: a change, a missing figure and every mark read', (theme) => {
    for (const green of greens(theme)) {
      for (const cls of ['.ch-delta--gain', '.ch-delta--loss']) expect(contrast(tokenHex(on(` ${cls}`, 'color')!, theme), green)).toBeGreaterThanOrEqual(4.5);
      // The paper's brass mark is 2:1 here, so the surface swaps it for the fill.
      expect(contrast(tokenHex(on('', '--ch-brass-mark')!, theme), green)).toBeGreaterThanOrEqual(3);
    }
    for (const cls of ['.ch-delta', '.ch-nodata']) expect(on(` ${cls}`, 'color')).toBe('--ch-on-green-2');
  });
});

describe('brass is opt-in', () => {
  it('every selector in brass.css names a .ch-br- class', () => {
    const offenders: string[] = [];
    postcss.parse(readFileSync(join(root, 'styles/brass.css'), 'utf8')).walkRules((rule) => {
      for (const selector of rule.selectors) if (!selector.includes('.ch-br-')) offenders.push(selector);
    });
    expect(offenders).toEqual([]);
  });

  it('shot entry uses none of it', () => {
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path);
        else files.push(path);
      }
    };
    for (const dir of ['track', 'entry', 'setup', 'recover']) walk(join(root, 'screens/rounds', dir));
    files.push(join(root, 'styles/rounds-track.css'));
    expect(files.length).toBeGreaterThan(4);
    expect(files.filter((f) => /ch-br-|ui\/Brass|--ch-brass(?!-glyph)/.test(readFileSync(f, 'utf8')))).toEqual([]);
  });
});

describe('the parts draw only what they are given', () => {
  it('a figure with no value says so and drops its unit', () => {
    const { container } = render(<StatFigure label="Putts" value={null} unit="per round" />);
    expect(container.textContent).toContain('No data');
    expect(container.textContent).not.toContain('per round');
  });

  it('a seat holds a lucide icon or a part of the game, at the sizes tabs asked for', () => {
    const { container } = render(<BrassSeat icon="putt" size={28} />);
    expect(container.querySelector('.ch-br-seat--28 > svg')!.getAttribute('viewBox')).toBe('0 0 16 16');
    expect(render(<BrassSeat icon={Flag} size={36} tone="quiet" />).container.querySelector('.ch-br-seat--36.ch-br-seat--quiet')).not.toBeNull();
  });

  it('a date seat is decoration unless it is named, and puts the word where it is told', () => {
    const plain = render(<DateSeat value="17" word="Jan" />).container.firstElementChild!;
    expect(plain.getAttribute('aria-hidden')).toBe('true');
    expect(plain.textContent).toBe('17Jan');
    const named = render(<DateSeat value="17" word="Jan" wordFirst label="January 17" />).container.firstElementChild!;
    expect(named.textContent).toBe('Jan17');
    expect([named.getAttribute('role'), named.getAttribute('aria-label'), named.getAttribute('aria-hidden')]).toEqual(['img', 'January 17', null]);
  });

  it('a green tile is a green surface, loading too, and its seat is the green one', () => {
    for (const el of [<Tile key="a" title="A" tone="green" icon="tee" />, <TileLoading key="b" title="A" tone="green" icon="tee" />]) {
      const tile = render(el).container.querySelector('section')!;
      expect(tile.className).toContain('ch-br-green ch-br-tile');
      expect(tile.querySelector('.ch-br-seat--green')).not.toBeNull();
    }
  });

  it('a lone percent sits against its figure, any other unit a space away', () => {
    const unit = (u: string) => render(<StatFigure label="x" value="58" unit={u} />).container.querySelector('.ch-br-fig__u')!.className;
    expect(unit('%')).toContain('ch-br-fig__u--tight');
    expect(unit('strokes')).not.toContain('tight');
  });

  it('a trend needs two points, and ends on the latest', () => {
    expect(render(<Spark values={[74]} label="one" />).container.innerHTML).toBe('');
    const { container } = render(<Spark values={[80, 70]} label="Scoring, 80 to 70" lowerIsUp />);
    // 70 is the better score, so the line ends high.
    expect((container.querySelector('.ch-br-spark__end') as HTMLElement).style.top).toBe('10%');
  });

  it('a meter holds its value and benchmark to the scale', () => {
    const { container } = render(<Meter value={140} benchmark={-5} label="x" />);
    expect((container.querySelector('.ch-br-meter__fill') as HTMLElement).style.width).toBe('100%');
    expect((container.querySelector('.ch-br-meter__tick') as HTMLElement).style.left).toBe('0%');
  });

  it('a tile takes a seat and a rank only when asked', () => {
    const plain = render(<Tile title="A">x</Tile>).container.querySelector('section')!;
    expect(plain.className).toBe('ch-tile');
    expect(plain.querySelector('.ch-br-seat')).toBeNull();
    const lead = render(
      <Tile title="B" icon={Flag} rank="lead">
        x
      </Tile>,
    ).container.querySelector('section')!;
    expect(lead.className).toContain('ch-br-frame');
    expect(lead.querySelector('.ch-br-seat')).not.toBeNull();
    expect(render(<BrassSeat icon={Flag} tone="foil" />).container.querySelector('.ch-br-seat--foil')).not.toBeNull();
  });
});
