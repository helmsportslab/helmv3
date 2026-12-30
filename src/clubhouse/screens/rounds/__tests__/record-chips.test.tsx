// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const motion = vi.hoisted(() => ({ reduced: false }));
vi.mock('../../../lib/reduced-motion', () => ({
  useChReducedMotion: () => motion.reduced,
  chMotionModeNow: () => (motion.reduced ? 'fade' : 'full'),
}));

const { RecordChips } = await import('../RecordChips');

const SEASON = { id: 'season-low', label: 'Season low', tier: 'filled', tie: false } as const;
const COURSE = { id: 'course-best', label: 'Best at Finley', tier: 'half', tie: false } as const;

let animate: ReturnType<typeof vi.fn>;
beforeEach(() => {
  motion.reduced = false;
  animate = vi.fn(() => ({ cancel: vi.fn() }));
  (Element.prototype as unknown as { animate: unknown }).animate = animate;
});
afterEach(() => {
  cleanup();
  delete (Element.prototype as unknown as { animate?: unknown }).animate;
});

/** The keyframes of the calls that play. */
const plays = () => animate.mock.calls.map(([k, o]) => ({ k, o: o as KeyframeAnimationOptions }));

describe('RecordChips (P-7 4.5.1)', () => {
  it('is a labelled list of at most two plain-text chips, the glyph hidden', () => {
    const { getByRole, container } = render(<RecordChips marks={[SEASON, COURSE, { id: 'season-putts', label: 'Fewest putts this season · 27', tier: 'hollow', tie: false }]} />);
    const list = getByRole('list', { name: 'Records' });
    expect([...list.querySelectorAll('li')].map((li) => li.textContent)).toEqual(['Season low', 'Best at Finley']);
    expect(container.querySelector('i')!.getAttribute('aria-hidden')).toBe('true');
    expect(container.querySelector('button, a')).toBeNull();
  });

  it('draws nothing without a record, and a revisit is still: no animation', () => {
    expect(render(<RecordChips marks={[]} />).container.innerHTML).toBe('');
    const { getByRole } = render(<RecordChips marks={[{ id: 'career-low', label: 'Career low', tier: 'filled', tie: false }]} />);
    expect(getByRole('list').className).toBe('ch-rv-rec');
    expect(animate).not.toHaveBeenCalled();
  });
});

describe('F3: the records row is reserved while the history streams', () => {
  it('holds an empty, hidden row of the chip’s height, and the chips take its place', () => {
    const { container, rerender, queryByRole } = render(<RecordChips marks={[]} pending />);
    const held = container.querySelector('.ch-rv-rec.is-held')!;
    expect(held).not.toBeNull();
    expect(held.getAttribute('aria-hidden')).toBe('true');
    expect(queryByRole('list')).toBeNull();
    rerender(<RecordChips marks={[SEASON]} />);
    expect(container.querySelector('.is-held')).toBeNull();
    expect(container.querySelectorAll('.ch-rv-rec__chip')).toHaveLength(1);
  });
});

describe('W13: the records moment on the round just posted', () => {
  it('fades each chip over the quick beat and scales its glyph 0.8 to 1 over the release beat, once', () => {
    const { rerender } = render(<RecordChips marks={[]} pending earned />);
    expect(animate).not.toHaveBeenCalled();
    rerender(<RecordChips marks={[SEASON, COURSE]} earned />);
    const runs = plays();
    const fades = runs.filter((r) => JSON.stringify(r.k).includes('opacity'));
    expect(fades.map((r) => r.k)).toEqual([
      [{ opacity: 0 }, { opacity: 1 }],
      [{ opacity: 0 }, { opacity: 1 }],
    ]);
    const scales = runs.filter((r) => JSON.stringify(r.k).includes('scale'));
    expect(scales).toHaveLength(2);
    expect(scales[0]!.k).toEqual([{ transform: 'scale(0.8)' }, { transform: 'none' }]);
    expect(scales[0]!.o.easing).toBe('cubic-bezier(0.29, 0.51, 0.03, 1)');
    for (const r of [...fades, ...scales]) expect(r.o.duration).toBe(300);
    // A later render (a refresh) never replays it.
    const n = animate.mock.calls.length;
    rerender(<RecordChips marks={[SEASON, COURSE]} earned />);
    expect(animate.mock.calls.length).toBe(n);
  });

  it('waits for the pushed review to land before it plays', async () => {
    const page = document.createElement('div');
    page.setAttribute('data-ch-arriving', '');
    document.body.appendChild(page);
    const { container } = render(<RecordChips marks={[SEASON]} earned />, { container: page });
    const chip = container.querySelector<HTMLElement>('.ch-rv-rec__chip')!;
    expect(plays()).toHaveLength(0);
    // Held hidden (an inline style, not an animation) until the page lands, then handed to the fade.
    expect(chip.style.opacity).toBe('0');
    await act(async () => {
      page.removeAttribute('data-ch-arriving');
      await Promise.resolve();
    });
    expect(plays().length).toBeGreaterThan(0);
    expect(chip.style.opacity).toBe('');
    page.remove();
  });

  it('under Reduce Motion the chips are simply there', () => {
    motion.reduced = true;
    render(<RecordChips marks={[SEASON]} earned />);
    expect(animate).not.toHaveBeenCalled();
  });
});
