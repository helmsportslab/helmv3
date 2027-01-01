// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, render } from '@testing-library/react';
import postcss from 'postcss';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { tourFixture } from '../../../preview/fixtures-tournaments';
import { PlayerEvent } from '../PlayerEvent';
import type { ChTourPlayerData } from '../types';

vi.mock('next/navigation', () => ({ usePathname: () => '/golf/dashboard/tournaments', useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }) }));
vi.mock('@/app/golf/actions/tournaments-player', () => ({ saveTournamentReflection: vi.fn() }));
vi.mock('@/app/golf/actions/tournaments-holes', () => ({ saveTournamentHole: vi.fn() }));

const fx = tourFixture('ready').player;
const draw = (d: ChTourPlayerData, phone = false, load: 'ready' | 'loading' = 'ready') => render(<PlayerEvent data={d} load={load} phone={phone} />).container;

const css = postcss.parse(readFileSync(join(import.meta.dirname, '../../../styles/tournaments-player.css'), 'utf8'));
const decls = (selector: string) => {
  const out: Record<string, string> = {};
  css.walkRules((r) => {
    if (r.selectors.includes(selector) && r.parent?.type === 'root') r.walkDecls((d) => void (out[d.prop] = d.value));
  });
  return out;
};

afterEach(cleanup);

/**
 * The list said one thing three times: a line under the title ("Your team’s events, with the days, the tee times and
 * your own scores."), then each section's own caption ("2 events on the calendar", "Your own scores, round by round").
 * The captions say it where it applies, so the page line is gone at both widths.
 */
describe('the player’s Tournaments list · said once', () => {
  it.each([
    ['desktop', false],
    ['phone', true],
  ])('%s: the title stands alone, and the sections keep their captions', (_, phone) => {
    const c = draw(fx.list, phone);
    expect(c.querySelector('h1')?.textContent).toBe('Tournaments');
    expect(c.textContent).not.toContain('Your team’s events, with the days');
    const captions = [...c.querySelectorAll('.ch-tour-note')].map((x) => x.textContent);
    // On the phone the one event that follows is the green card's foot, so only Played is a titled card.
    expect(captions).toEqual(phone ? ['Your total, to par'] : ['Your own scores, round by round']);
  });

  it('desktop: nothing sits between the title and the head’s rule', () => {
    const c = draw(fx.list);
    expect(c.querySelector('.ch-tour-head__t p')).toBeNull();
  });
});

/** Approved look (coach Home, docs/clubhouse/SCREEN-RECIPE.md): every group is one card, and its rows stand on the card's inset. */
describe('the player’s Tournaments · Played is a table in its card', () => {
  it('the table is drawn in the card, with no sheet inside it', () => {
    const table = draw(fx.list).querySelector('[role="table"]')!;
    expect(table.closest('.ch-tile')).not.toBeNull();
    expect(table.classList.contains('ch-sheet')).toBe(false);
  });

  it('a row is 64 tall, its words on the title’s edge and its wash 12 past them, one hairline between rows', () => {
    expect(decls('.ch-tour-pl-res__row')).toMatchObject({ 'min-height': '64px', padding: '8px 12px' });
    expect(decls('.ch-tour-pl-res')['margin-inline']).toBe('calc(-1 * var(--ch-space-3))');
    expect(decls('.ch-tour-pl-res__row + .ch-tour-pl-res__row::before')).toMatchObject({ inset: '0 12px auto', height: 'var(--ch-hairline-w)', background: 'var(--ch-separator)' });
    expect(decls('.ch-tour-pl-res__row.is-head')).toMatchObject({ 'min-height': '0', 'padding-block': '12px' });
  });

  it('an event’s rounds and notes draw no card of their own', () => {
    for (const list of ['.ch-tour-pl-rounds', '.ch-tour-pl-notes']) {
      expect(decls(list)['box-shadow']).toBeUndefined();
      expect(decls(list)['border-radius']).toBeUndefined();
    }
    expect(decls('.ch-tour-pl-round').padding).toBe('12px 0');
    expect(decls('.ch-tour-pl-note').padding).toBe('12px 0');
  });
});

/**
 * In one phone page two cards of rows washed to two widths: the kit's ledger row (Coming up) reaches 12 past its text, and
 * the played row reached 8. The played row takes the kit's 12, so a press tints the same band in both cards.
 */
describe('the player’s Tournaments · one press band on a phone', () => {
  it('a played row bleeds 12 past its text, as the kit’s ledger row does', () => {
    const ui = postcss.parse(readFileSync(join(import.meta.dirname, '../../../styles/ui.css'), 'utf8'));
    const kit: Record<string, string> = {};
    ui.walkRules((r) => {
      if (r.selector === '.ch-lgr__row.is-link' && r.parent?.type === 'root') r.walkDecls((d) => void (kit[d.prop] = d.value));
    });
    const row = decls('.ch-tour-pl-row');
    expect(row['margin-inline']).toBe(kit['margin-inline']);
    expect(row.padding).toBe(`8px ${kit['padding-inline']}`);
    expect(row['border-radius']).toBe(kit['border-radius']);
  });
});

/** The page drew its "opens" chevron at three sizes: 18 on the green card, 16 on the kit's rows, 15 in the table. It is the kit's 16 everywhere. */
describe('the player’s Tournaments · one chevron', () => {
  it.each([
    ['desktop', false],
    ['phone', true],
  ])('%s: every chevron is the kit’s 16', (_, phone) => {
    const sizes = [...draw(fx.list, phone).querySelectorAll('svg.lucide-chevron-right')].map((x) => x.getAttribute('width'));
    expect(sizes.length).toBeGreaterThanOrEqual(fx.list.list.length);
    expect(new Set(sizes)).toEqual(new Set(['16']));
  });
});

/** Loading, each group waits as its own card under its own title, so nothing moves when the read comes back. */
describe('the player’s Tournaments · the list waits where it lands', () => {
  const titles = (c: Element) => [...c.querySelectorAll('h2')].map((x) => x.textContent);
  it.each([
    ['desktop', false],
    ['phone', true],
  ])('%s: the waiting cards carry titles the loaded page has', (_, phone) => {
    const waiting = draw(fx.list, phone, 'loading');
    expect(waiting.querySelector('[data-ch-tour-view="player"]')?.getAttribute('aria-busy')).toBe('true');
    const held = titles(waiting);
    expect(held).toContain('Played');
    cleanup();
    const loaded = titles(draw(fx.list, phone));
    expect(loaded).toEqual(expect.arrayContaining(held));
  });

  it('the loaded desktop is two columns', () => {
    expect(draw(fx.list).querySelector('.ch-tour-pl-body--list.is-two')!.children).toHaveLength(2);
  });
});

/**
 * On a phone "Coming up · 1 event" was a whole titled card for one row. A single following event is now the green card's
 * foot. A link cannot sit inside a link, so on the phone the card is the coach's card (TournamentsHome): a named group
 * whose title opens the next event and whose foot opens the one after. Two or more following events keep their card.
 */
describe('the player’s Tournaments · one following event is the card’s foot (phone)', () => {
  const coming = fx.list.list.filter((x) => x.status !== 'complete');
  const played = fx.list.list.filter((x) => x.status === 'complete');
  const [next, then] = coming as [(typeof coming)[number], (typeof coming)[number]];
  const hrefOf = (id: string) => `/golf/dashboard/tournaments/${id}`;

  it('the fixture has exactly one event after the next', () => {
    expect(coming).toHaveLength(2);
  });

  it('the card is a named group, and its title is the link to the next event', () => {
    const card = draw(fx.list, true).querySelector('.ch-tour-pl-next')!;
    expect(card.tagName).toBe('DIV');
    expect(card.getAttribute('role')).toBe('group');
    expect(card.getAttribute('aria-label')).toBe(`Up next: ${next.name}`);
    expect(card.classList.contains('is-link')).toBe(false);
    const title = card.querySelector('.ch-feat__title a')!;
    expect(title.getAttribute('href')).toBe(hrefOf(next.eventId));
    expect(title.textContent).toBe(next.name);
    expect(title.querySelector('svg.lucide-chevron-right')).not.toBeNull();
  });

  it('the one following event is the foot: a second link, named, with when, where and how far off', () => {
    const c = draw(fx.list, true);
    const foot = c.querySelector('.ch-tour-pl-next .ch-feat__foot')!;
    const links = foot.querySelectorAll('a');
    expect(links).toHaveLength(1);
    expect(links[0]!.getAttribute('href')).toBe(hrefOf(then.eventId));
    expect(links[0]!.querySelector('b')!.textContent).toBe(then.name);
    expect(links[0]!.textContent).toMatch(/^Also coming up: /);
    expect(links[0]!.querySelector('.ch-sr-only')!.textContent).toBe('Also coming up: ');
    expect([...links[0]!.querySelectorAll('.ch-tour-pl-bits > span > span')].map((x) => x.textContent)).toEqual([expect.stringMatching(/^[A-Z][a-z]{2} \d/), then.courseName, expect.stringMatching(/^In \d+ days$/)]);
    // No titled card for one row, and no link inside a link.
    expect(c.querySelector('#ch-tour-pl-up-t')).toBeNull();
    expect(c.querySelector('.ch-tour-pl-later')).toBeNull();
    expect(c.querySelector('a a')).toBeNull();
    // Every event is still one tap away: the next, the one after, and each played (My scoring's chart links the played ones too).
    const hrefs = [...c.querySelectorAll<HTMLAnchorElement>('a[href^="/golf/dashboard/tournaments/"]')].filter((a) => !a.closest('#ch-tour-pl-score, .ch-tour-par')).map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual([next, then, ...played].map((x) => hrefOf(x.eventId)));
  });

  it('with two or more following events the Coming up card stays, and the green card has no foot', () => {
    const third = { ...then, eventId: 'e-third', name: 'Third Event' };
    const c = draw({ ...fx.list, list: [...coming, third, ...played] }, true);
    expect(c.querySelector('.ch-tour-pl-next .ch-feat__foot')).toBeNull();
    expect(c.querySelector('#ch-tour-pl-up-t')!.textContent).toBe('Coming up');
    expect([...c.querySelectorAll('.ch-tour-pl-later .ch-lgr__row')].map((a) => a.getAttribute('href'))).toEqual([hrefOf(then.eventId), hrefOf('e-third')]);
    expect(c.querySelector('.ch-tile__meta')!.textContent).toBe('2 events');
  });

  it('with nothing after it the green card has no foot', () => {
    const c = draw({ ...fx.list, list: [next, ...played] }, true);
    expect(c.querySelector('.ch-tour-pl-next .ch-feat__foot')).toBeNull();
    expect(c.querySelector('.ch-tour-pl-next .ch-feat__title a')!.getAttribute('href')).toBe(hrefOf(next.eventId));
  });

  it('desktop is unchanged: the whole card is the one link, and the following event is a row under it', () => {
    const c = draw(fx.list);
    const card = c.querySelector('.ch-tour-pl-next')!;
    expect(card.tagName).toBe('A');
    expect(card.getAttribute('href')).toBe(hrefOf(next.eventId));
    expect(card.querySelector('a')).toBeNull();
    expect(card.querySelector('.ch-feat__foot')).toBeNull();
    expect(c.querySelectorAll('.ch-tour-pl-later .ch-lgr__row')).toHaveLength(1);
  });

  it('both links reach 44 to the finger, dim while pressed and take the on-dark ring', () => {
    expect(decls('.ch-tour-pl-next__open::after')).toMatchObject({ position: 'absolute', inset: 'min(0px, calc(50% - 22px)) 0' });
    expect(decls('.ch-tour-pl-next__then')).toMatchObject({ 'min-height': '44px' });
    for (const link of ['.ch-tour-pl-next__open', '.ch-tour-pl-next__then']) {
      expect(decls(`${link}[data-ch-pressed]`)).toMatchObject({ opacity: '0.55' });
      expect(decls(`.ch-tour-pl ${link}:focus-visible`)).toMatchObject({ outline: '2px solid var(--ch-border-focus-on-dark)' });
    }
  });
});

/**
 * The shell rings every focused control in green (base.css, `.ch-root :focus-visible`, two classes). This page's own focus
 * rules were one class and a pseudo-class, a tie the shell won by source order: the green card's links showed a green
 * ring on green (about 1.3:1), and a Played row drew a second ring round its name. Each rule is now written from the
 * page's root, so it outranks the shell's wherever the sheets load.
 */
describe('the player’s Tournaments · the page’s focus rings outrank the shell’s', () => {
  const src = readFileSync(join(import.meta.dirname, '../../../styles/tournaments-player.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

  it('every :focus-visible rule starts at the page root', () => {
    const focus: string[] = [];
    css.walkRules((r) => {
      for (const sel of r.selectors) if (sel.includes(':focus-visible')) focus.push(sel);
    });
    expect(focus.length).toBeGreaterThanOrEqual(6);
    expect(focus.filter((sel) => !sel.startsWith('.ch-tour-pl '))).toEqual([]);
    expect(src).not.toMatch(/\n\.ch-tour-pl-[\w-]+:focus-visible/);
  });

  it('on the green card the ring is the on-dark one, for the card and for its two phone links', () => {
    for (const sel of ['.ch-tour-pl .ch-tour-pl-next:focus-visible', '.ch-tour-pl .ch-tour-pl-next__open:focus-visible', '.ch-tour-pl .ch-tour-pl-next__then:focus-visible']) {
      expect(decls(sel)).toMatchObject({ outline: '2px solid var(--ch-border-focus-on-dark)', 'outline-offset': '2px' });
    }
  });

  it('a Played row has one ring, the row’s, and none round its name', () => {
    expect(decls('.ch-tour-pl .ch-tour-pl-res__open:focus-visible')).toEqual({ outline: 'none' });
    expect(decls('.ch-tour-pl .ch-tour-pl-res__open:focus-visible::after')).toMatchObject({ outline: '2px solid var(--ch-border-focus)', 'outline-offset': '-2px' });
  });
});

/** Coach audit 13 Nov 2026: an event past its day that the coach hasn't closed is never "Live" or "in N days" to a player. */
describe('the player’s next event, past its day and not closed', () => {
  it('says Not final yet, not Live', () => {
    const first = fx.list.list.find((r) => r.status !== 'complete')!;
    const list = fx.list.list.map((r) => (r.eventId === first.eventId ? { ...r, status: 'live' as const, show: 'needs_closing' as const } : r));
    const c = draw({ ...fx.list, list });
    const card = c.querySelector('.ch-tour-pl-next') as HTMLElement;
    expect(card.textContent).toContain('Not final yet');
    expect(card.textContent).not.toMatch(/\bLive\b/);
  });
});
