// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { createRef, StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { leadFrame } from '../lead-count';
import { RoundsBarTitle, RoundsHead, type RoundsHeadProps } from '../RoundsHead';

/** Which media queries answer yes: the phone layout, Reduce Motion. */
let phone = false;
let reduce = false;
beforeEach(() => {
  phone = false;
  reduce = false;
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (q: string) => ({ matches: /prefers-reduced-motion/.test(q) ? reduce : /max-width: 820px/.test(q) ? phone : false, media: q, addEventListener: () => {}, removeEventListener: () => {} }) as unknown as MediaQueryList,
  );
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const FIGURES = [{ label: 'Best', value: '70', note: 'Apr 18' }, { label: 'Putts', value: '34.3' }];
const HEADS: Record<string, RoundsHeadProps> = {
  row: { titleId: 't', title: 'This season', sub: '9 current players', layout: 'row', tools: <button>All players</button>, lead: { value: '75.6', line: 'team average' }, figures: FIGURES },
  side: { titleId: 't', title: 'Rounds', panel: <p>Finley GC</p>, lead: { value: '72.8', line: '+1.3 a round' }, figures: FIGURES, chart: <i /> },
  round: { titleId: 't', title: 'Finley GC', joined: true, travel: true, back: { label: 'Rounds', href: '/r' }, lead: { value: '74', line: '+2 to par' }, chart: <i />, view: <button>None</button> },
  wide: { titleId: 't', title: 'Pine Hollow', layout: 'wide', lead: { value: '75.7', line: '+3.7 a round' }, figures: FIGURES, chart: <i /> },
};

describe('RoundsHead', () => {
  it.each(Object.entries(HEADS))('%s: one heading, with the id its page points at, and none of the shell’s head marks', (_, props) => {
    const { container } = render(<RoundsHead {...props} />);
    const heading = screen.getAllByRole('heading');
    expect(heading).toHaveLength(1);
    expect(heading[0]!.tagName).toBe('H1');
    expect(heading[0]!.id).toBe('t');
    expect(container.querySelector('[data-canopy-head]')).toBeNull();
  });

  it.each(Object.entries(HEADS))('%s: loading keeps the title and the labels as words, and shows no number', (_, props) => {
    const { container } = render(<RoundsHead {...props} lead={undefined} loading />);
    expect(screen.getByRole('heading').textContent).toBe(props.title);
    for (const f of props.figures ?? []) {
      expect(screen.getByText(f.label)).toBeTruthy();
      expect(screen.queryByText(String(f.value))).toBeNull();
    }
    expect(container.querySelector('.ch-rf__lead .ch-rf__bar')).toBeTruthy();
  });

  it('keeps a number already known while the rest loads', () => {
    render(<RoundsHead titleId="t" title="Finley GC" travel loading lead={{ value: '74', line: '' }} />);
    expect(screen.getByText('74')).toBeTruthy();
  });

  it('is only a title row when there is nothing else', () => {
    const { container } = render(<RoundsHead titleId="t" title="Rounds" sub="No rounds yet" />);
    expect(container.querySelector('.ch-rf__body')).toBeNull();
  });

  it('names the title and the lead for the move from a row, only when it travels', () => {
    const { container, rerender } = render(<RoundsHead {...HEADS.round!} />);
    expect(screen.getByRole('heading').dataset).toMatchObject({ chShare: 'round-course', chShareFit: 'type' });
    expect(container.querySelector('[data-ch-share="round-score"]')?.textContent).toBe('74');
    rerender(<RoundsHead {...HEADS.round!} travel={false} />);
    expect(container.querySelector('[data-ch-share]')).toBeNull();
  });

  it('puts Back on the desktop only, and leaves a new-tab click to the browser', () => {
    const onBack = vi.fn();
    render(<RoundsHead titleId="t" title="Round" back={{ label: 'Rounds', href: '/r', onBack }} />);
    const back = screen.getByRole('link', { name: 'Back to Rounds' });
    back.addEventListener('click', (e) => e.preventDefault());
    fireEvent.click(back, { metaKey: true });
    expect(onBack).not.toHaveBeenCalled();
    fireEvent.click(back);
    expect(onBack).toHaveBeenCalledTimes(1);
    cleanup();
    phone = true;
    render(<RoundsHead titleId="t" title="Round" back={{ label: 'Rounds', href: '/r', onBack }} />);
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('reads its tools after the title on a desk, and last on a phone', () => {
    const last = () => document.querySelector('.ch-rf')!.lastElementChild!.className;
    render(<RoundsHead {...HEADS.row!} />);
    expect(within(document.querySelector('.ch-rf__top') as HTMLElement).getByText('All players')).toBeTruthy();
    cleanup();
    phone = true;
    render(<RoundsHead {...HEADS.row!} />);
    expect(last()).toBe('ch-rf__tools');
  });

  it('reads lead, chart, figures on a phone, as the eye does, and figures beside their lead on a desk', () => {
    const order = () => Array.from(document.querySelectorAll('.ch-rf__lead, .ch-rf__chart, .ch-rf__figs, .ch-rf__view')).map((el) => el.classList[0]!.replace('ch-rf__', ''));
    const props = { ...HEADS.round!, figures: FIGURES };
    render(<RoundsHead {...props} />);
    expect(order()).toEqual(['lead', 'figs', 'chart', 'view']);
    cleanup();
    phone = true;
    render(<RoundsHead {...props} />);
    expect(order()).toEqual(['lead', 'chart', 'figs', 'view']);
  });

  it('opens a figure as a link or a button', () => {
    const pick = vi.fn();
    render(<RoundsHead titleId="t" title="x" layout="wide" figures={[{ label: 'Best', value: '70', href: '/best' }, { label: 'Low', value: '67', onPick: pick }]} />);
    expect(screen.getByRole('link', { name: /Best\s*70/ }).getAttribute('href')).toBe('/best');
    fireEvent.click(screen.getByRole('button', { name: /Low\s*67/ }));
    expect(pick).toHaveBeenCalled();
  });
});

describe('the lead number settles', () => {
  const run = () => {
    const frames: FrameRequestCallback[] = [];
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((f) => frames.push(f));
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});
    const view = render(<RoundsHead titleId="t" title="x" lead={{ value: '75.6', countTo: 75.6, line: 'average' }} />);
    const at = (ms: number) => act(() => frames.splice(0).forEach((f) => f(ms)));
    return { ...view, at };
  };
  const shown = () => document.querySelector('.ch-count__run')?.textContent ?? document.querySelector('.ch-rf__n')?.textContent;

  it('from 90% to its value, with the final figure read out and holding the width all along', () => {
    const { at } = run();
    expect(shown()).toBe('68.0');
    expect(document.querySelector('.ch-count__ghost')?.textContent).toBe('75.6');
    expect(document.querySelector('.ch-rf__n .ch-sr-only')?.textContent).toBe('75.6');
    at(1000);
    at(1200);
    expect(Number(shown())).toBeGreaterThan(68);
    at(1460);
    expect(shown()).toBe('75.6');
    expect(document.querySelector('.ch-count')).toBeNull();
  });
  it('not with Reduce Motion', () => {
    reduce = true;
    run();
    expect(document.querySelector('.ch-count')).toBeNull();
    expect(shown()).toBe('75.6');
  });
  it('not with Animations off', () => {
    document.documentElement.setAttribute('data-motion', 'off');
    run();
    document.documentElement.removeAttribute('data-motion');
    expect(document.querySelector('.ch-count')).toBeNull();
  });
  it('once: a value that changes later is simply shown, settled or halfway', () => {
    const { at, rerender } = run();
    const change = (value: string) => rerender(<RoundsHead titleId="t" title="x" lead={{ value, countTo: Number(value), line: 'average' }} />);
    expect(shown()).toBe('68.0');
    at(1000);
    at(1200);
    change('72.0');
    expect(shown()).toBe('72.0');
    expect(document.querySelector('.ch-count')).toBeNull();
    change('75.6');
    expect(document.querySelector('.ch-count')).toBeNull();
    cleanup();
    const again = run();
    again.at(1000);
    again.at(1460);
    again.rerender(<RoundsHead titleId="t" title="x" lead={{ value: '71.0', countTo: 71, line: 'average' }} />);
    expect(shown()).toBe('71.0');
  });
  it('also under React’s development double run', () => {
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 1);
    render(<StrictMode><RoundsHead titleId="t" title="x" lead={{ value: '75.6', countTo: 75.6, line: 'average' }} /></StrictMode>);
    expect(shown()).toBe('68.0');
  });
  it('never when the score travels from its row, whose copy reads this element’s words', () => {
    render(<RoundsHead titleId="t" title="x" travel lead={{ value: '74', countTo: 74, line: '+2' }} />);
    expect(document.querySelector('[data-ch-share="round-score"]')?.textContent).toBe('74');
  });
  it('keeps the value’s decimals and signs', () => {
    expect(leadFrame('74', 74, 0)).toBe('67');
    expect(leadFrame('+1.3', 1.3, 1)).toBe('+1.3');
  });
  // Last here: a Back is remembered for a second and a half.
  it('not on Back', () => {
    window.dispatchEvent(new PopStateEvent('popstate'));
    run();
    expect(document.querySelector('.ch-count')).toBeNull();
  });
});

describe('RoundsBarTitle', () => {
  const scrollTo = (y: number) => {
    Object.defineProperty(window, 'scrollY', { value: y, configurable: true });
    act(() => void window.dispatchEvent(new Event('scroll')));
  };
  afterEach(() => scrollTo(0));
  it('swaps the bar’s words over 14 to 38px, for the eye only', () => {
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((f) => (f(0), 0));
    const head = createRef<HTMLElement>();
    const { container } = render(<><RoundsBarTitle rest="Round" title="Finley GC" head={head} /><RoundsHead headRef={head} titleId="t" title="Finley GC" /></>);
    const [rest, next] = Array.from(container.querySelectorAll<HTMLElement>('.ch-rf-bt > span'));
    expect([rest!.style.opacity, next!.style.opacity]).toEqual(['', '0']);
    scrollTo(20);
    expect([rest!.style.opacity, next!.style.opacity]).toEqual(['0.5', '0']);
    scrollTo(32);
    expect([rest!.style.opacity, next!.style.opacity]).toEqual(['0', '0.5']);
    expect(screen.getByRole('heading').style.opacity).toBe('0');
    scrollTo(60);
    expect([rest!.style.opacity, next!.style.opacity]).toEqual(['0', '1']);
    expect(screen.getAllByRole('heading')).toHaveLength(1);
    expect(container.querySelector('.ch-rf-bt')?.getAttribute('aria-hidden')).toBe('true');
  });
  it('draws one word when both are the same, and only once the masthead’s own has gone', () => {
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((f) => (f(0), 0));
    const { container } = render(<RoundsBarTitle rest="Rounds" title="Rounds" head={createRef()} />);
    const words = container.querySelectorAll<HTMLElement>('.ch-rf-bt > span');
    expect(words).toHaveLength(1);
    expect(words[0]!.style.opacity).toBe('0');
    scrollTo(38);
    expect(words[0]!.style.opacity).toBe('1');
  });
  it('gives words that land while the page is scrolled the fade they would have had', async () => {
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((f) => (f(0), 0));
    const head = createRef<HTMLElement>();
    const page = (sub?: string) => <><RoundsBarTitle rest="Round" title="Finley GC" head={head} /><RoundsHead headRef={head} titleId="t" title="Finley GC" sub={sub} loading={!sub} /></>;
    const { container, rerender } = render(page());
    scrollTo(60);
    rerender(page('Oct 14'));
    await act(async () => {});
    expect(container.querySelector<HTMLElement>('.ch-rf__sub')?.style.opacity).toBe('0');
  });
});
