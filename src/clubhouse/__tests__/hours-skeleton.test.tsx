import { cleanup, render } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { HoursSkeleton } from '../screens/calendar/hours/HoursSkeleton';

/**
 * Practice hours in waiting is the page's shape (P006): the head, the week's line, the week (the table on a Mac, a block a player
 * on a phone), then What counted with its days' events, in the page's own classes. It drew a 320px block and a 160px one.
 */
afterEach(cleanup);

const classes = (els: Iterable<Element>) => [...els].map((el) => el.className);

describe('Practice hours in waiting', () => {
  it('CH-6480 the head, the week’s line, the week at each width, then What counted', () => {
    const { container } = render(<HoursSkeleton />);
    const main = container.querySelector('main.ch-hrs')!;
    expect(main.getAttribute('data-ch-code')).toBe('CH-6480');
    expect(main.getAttribute('aria-busy')).toBe('true');
    expect(classes(main.children)).toEqual(['ch-hrs-h', 'ch-hrs-status', 'ch-hrs-board', 'ch-hrs-sk-desk', 'ch-hrs-sk-phone', 'ch-sec']);
  });

  it('CH-6480 the Mac’s table: the head row of ten, then a row a player, who first, the seven days, the week and the days off', () => {
    const { container } = render(<HoursSkeleton />);
    const tbl = container.querySelector('.ch-hrs-sk-desk > .ch-hrs-tbl')!;
    expect(tbl.getAttribute('aria-hidden')).toBe('true');
    const rows = [...tbl.querySelectorAll(':scope > .ch-hrs-tr')];
    expect(rows.length).toBe(7);
    expect(rows[0]!.classList.contains('ch-hrs-tr--head')).toBe(true);
    expect(rows[0]!.children.length).toBe(10);
    for (const row of rows.slice(1)) {
      expect(classes(row.children)).toEqual(['ch-hrs-who', ...Array<string>(9).fill('r ch-hrs-td')]);
      expect(row.querySelector('.ch-hrs-who > .ch-hrs-who__t')).not.toBeNull();
    }
    // A table in waiting says nothing to a screen reader: no roles a loaded table has.
    expect(tbl.querySelector('[role]')).toBeNull();
  });

  it('CH-6480 the phone’s blocks: a player a block, the name and the week’s figure, then the seven days', () => {
    const { container } = render(<HoursSkeleton />);
    const cards = [...container.querySelectorAll('.ch-hrs-sk-phone > ul.ch-hrs-pl > li.ch-hrs-pc')];
    expect(cards.length).toBe(5);
    for (const card of cards) {
      expect(classes(card.children)).toEqual(['ch-hrs-pc__h', 'ch-hrs-pc__days']);
      expect(card.querySelectorAll('.ch-hrs-pc__days > li').length).toBe(7);
    }
  });

  it('CH-6480 What counted: its heading, then two days, each its date beside its events', () => {
    const { container } = render(<HoursSkeleton />);
    const sec = container.querySelector('main > section.ch-sec')!;
    expect(sec.querySelector(':scope > .ch-sec__head > .ch-sec__titles')).not.toBeNull();
    const days = [...sec.querySelectorAll('.ch-hrs-ev > .ch-hrs-ev__day')];
    expect(days.map((d) => classes(d.children))).toEqual([
      ['ch-hrs-ev__dt', 'ch-hrs-ev__l'],
      ['ch-hrs-ev__dt', 'ch-hrs-ev__l'],
    ]);
    expect(days.map((d) => d.querySelectorAll('.ch-hrs-ev__l > .ch-hrs-ln').length)).toEqual([2, 1]);
  });

  it('CH-6480 draws neither stand-in block', () => {
    const { container } = render(<HoursSkeleton />);
    const heights = [...container.querySelectorAll<HTMLElement>('.ch-skel')].map((el) => el.style.height);
    expect(heights).not.toContain('320px');
    expect(heights).not.toContain('160px');
  });

  it('CH-6480 the width shows one week: the table on a Mac, the blocks on a phone', () => {
    const css = readFileSync(join(process.cwd(), 'src/clubhouse/styles/hours.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(css).toMatch(/\n\.ch-hrs-sk-desk \{\s*display: contents;\s*\}\n\.ch-hrs-sk-phone \{\s*display: none;\s*\}/);
    const phone = css.indexOf('@media (max-width: 820px), (max-height: 500px) and (pointer: coarse) {\n  .ch-hrs-sk-desk');
    expect(phone).toBeGreaterThan(-1);
    const block = css.slice(phone, css.indexOf('\n}', phone));
    expect(block).toMatch(/\.ch-hrs-sk-desk \{\s*display: none;\s*\}/);
    expect(block).toMatch(/\.ch-hrs-sk-phone \{\s*display: contents;\s*\}/);
  });
});
