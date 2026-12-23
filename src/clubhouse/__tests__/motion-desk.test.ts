// The motion gate's desktop interaction rules (e2e/clubhouse-gate/desk.ts), without a browser: the palette's open and
// close beats and its still result rows, and a desktop history Back that never runs on an ease-in.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import {
  DESK_SAMPLER,
  PALETTE_CLOSE_MS,
  PALETTE_OPEN_MS,
  backPageRows,
  judgeBack,
  judgePalette,
  startsSlow,
  type DeskRow,
} from '../../../e2e/clubhouse-gate/desk';
import { CH_DUR_MS, CH_EASE_IOS, CH_EASE_OUT } from '../lib/motion';

const row = (over: Partial<DeskRow> = {}): DeskRow => ({
  at: 16, tags: [], kind: 'Animation', name: '', target: 'div.ch-modal__panel.ch-cmd-panel', pseudo: null, duration: 100, delay: 0, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', ...over,
});

describe('the palette beats are the doctrine', () => {
  it('opens over the glass search\'s own beat in tokens.css and closes over the press beat', () => {
    const tokens = readFileSync(join(process.cwd(), 'src/clubhouse/styles/tokens.css'), 'utf8');
    expect(PALETTE_OPEN_MS).toBe(Number(/--ch-gl-in:\s*(\d+)ms/.exec(tokens)?.[1]));
    expect(PALETTE_CLOSE_MS).toBe(CH_DUR_MS.press);
  });
});

describe('judgePalette', () => {
  it('passes an open inside the beat, a 110 ms close and still rows', () => {
    expect(judgePalette({
      open: [row({ tags: ['panel'], duration: 100 }), row({ target: 'dialog.ch-cmd-dialog', duration: 100 })],
      typed: [],
      close: [row({ tags: ['panel'], duration: 110 })],
    })).toEqual([]);
  });

  it('counts the delay: a panel that waits before it opens is late', () => {
    expect(judgePalette({ open: [row({ tags: ['panel'], duration: 300, delay: 40 })], close: [] })).toEqual([
      'palette: the panel opens over 340 ms (div.ch-modal__panel.ch-cmd-panel Animation), at most 320',
    ]);
  });

  it('fails a slow open, a slow close and a result row moving in any phase', () => {
    expect(judgePalette({
      open: [row({ tags: ['panel'], duration: 420 }), row({ tags: ['row'], target: 'div.ch-cmd-item', kind: 'CSSAnimation', name: 'ch-arrive', duration: 180 })],
      typed: [row({ tags: ['row'], target: 'div.ch-cmd-item', kind: 'CSSTransition', name: 'transform', duration: 260 })],
      close: [row({ tags: ['panel'], duration: 180 })],
    })).toEqual([
      'palette: a result row animates as it opens (div.ch-cmd-item ch-arrive)',
      'palette: a result row animates as you type (div.ch-cmd-item transform)',
      'palette: the panel closes over 180 ms (div.ch-modal__panel.ch-cmd-panel Animation), at most 110',
      'palette: the panel opens over 420 ms (div.ch-modal__panel.ch-cmd-panel Animation), at most 320',
    ]);
  });

  it('lets an instant swap on a row through (1 ms is how Animations off swaps)', () => {
    expect(judgePalette({ open: [row({ tags: ['row'], duration: 1 })], close: [] })).toEqual([]);
  });
});

describe('startsSlow', () => {
  it('flags the ease-in family and passes the two curves', () => {
    for (const e of ['ease-in', 'ease', 'ease-in-out', 'cubic-bezier(0.4, 0, 1, 1)', 'cubic-bezier(0.42, 0, 0.58, 1)', 'cubic-bezier(0, 0, 0.5, 0.2)']) {
      expect(startsSlow(e), e).toBe(true);
    }
    for (const e of [`cubic-bezier(${CH_EASE_IOS.join(', ')})`, `cubic-bezier(${CH_EASE_OUT.join(', ')})`, 'ease-out', 'linear', 'linear(0, 0.3 10%, 1)', 'steps(4)', 'cubic-bezier(0, 0, 0, 1)']) {
      expect(startsSlow(e), e).toBe(false);
    }
  });
});

describe('judgeBack', () => {
  const page = (over: Partial<DeskRow>) => row({ tags: ['page'], target: 'div.ch-frame-fading', duration: 120, ...over });

  it('passes a crossfade on ease-out and fails one on an ease-in, the copy or a view transition alike', () => {
    expect(judgeBack([page({}), page({ target: 'main#ch-content', duration: 180 })])).toEqual([]);
    expect(judgeBack([
      page({ easing: 'ease-in' }),
      row({ target: 'html', pseudo: '::view-transition-old(ch-page)', kind: 'CSSAnimation', name: '-ua-view-transition-fade-out', easing: 'cubic-bezier(0.4, 0, 1, 1)' }),
    ])).toEqual([
      'back: div.ch-frame-fading Animation runs on ease-in, an ease-in',
      'back: html::view-transition-old(ch-page) -ua-view-transition-fade-out runs on cubic-bezier(0.4, 0, 1, 1), an ease-in',
    ]);
  });

  it('judges only the page: an ease-in elsewhere is not a Back', () => {
    expect(judgeBack([row({ target: 'div.ch-tip', easing: 'ease-in' })])).toEqual([]);
    expect(backPageRows([row({ target: 'div.ch-tip' }), page({})])).toHaveLength(1);
  });
});

describe('DESK_SAMPLER', () => {
  it('is a self-contained script that defines start and stop once', () => {
    const w: { __chDesk?: { start: (t: unknown) => void; stop: () => unknown[] } } = {};
    const run = new Function('window', 'document', 'performance', 'requestAnimationFrame', `return ${DESK_SAMPLER};`);
    const doc = { getAnimations: () => [] };
    run(w, doc, { now: () => 0 }, () => 0);
    expect(typeof w.__chDesk?.start).toBe('function');
    w.__chDesk!.start([['panel', '.ch-cmd-panel', 'self']]);
    expect(w.__chDesk!.stop()).toEqual([]);
  });
});
