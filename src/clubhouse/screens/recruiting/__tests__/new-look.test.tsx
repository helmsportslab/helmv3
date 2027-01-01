import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn() }), usePathname: () => '/golf/dashboard/recruiting' }));

import { CH_STAGES } from '../../../data/recruiting-shape';
import { PREVIEW_PROSPECTS } from '../../../preview/fixtures-recruiting';
import { ClubhouseMarker } from '../../../shell/context';
import { NextStepPlate, NextStepSection } from '../parts';
import { NoMatch } from '../RecruitingDesktop';
import { RecruitingSkeleton } from '../RecruitingSkeleton';

/** Recruiting in the new look (30 Dec 2026): what the swap had to put right, and what loading already says. */
const css = readFileSync(join(process.cwd(), 'src/clubhouse/styles/recruiting.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const bodies = (part: string) => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1]!.includes(part)).map((m) => m[2]!).join('\n');
const now = new Date('2026-09-25T15:00:00.000Z');
const late = { ...PREVIEW_PROSPECTS[0]!, stage: 'recruiting' as const, nextStepLabel: 'Call', nextStepDate: '2026-09-22' };

describe('a late step says so in words', () => {
  const shown = (el: HTMLElement) => {
    expect(el.closest('.ch-sr-only')).toBeNull();
    expect(el.textContent).toBe('Overdue: ');
  };
  it('on a row, and in the prospect', () => {
    render(<NextStepPlate p={late} now={now} tz="America/New_York" />);
    shown(screen.getByText(/^Overdue:/));
  });
  it('in the prospect’s own next step', () => {
    render(<NextStepSection p={late} now={now} tz="America/New_York" onEdit={() => {}} />);
    shown(screen.getByText(/^Overdue:/));
  });
});

describe('an empty stage names a way out that the screen has', () => {
  const at = (phone: boolean) => {
    const { container } = render(
      // eslint-disable-next-line jsx-a11y/aria-role -- role is a component prop, not an ARIA role
      <ClubhouseMarker role="coach">
        <NoMatch phone={phone} query="" stage="offered" onClear={() => {}} onAll={() => {}} />
      </ClubhouseMarker>,
    );
    expect(screen.getByRole('button', { name: 'Show all stages' })).toBeTruthy();
    return container.textContent;
  };
  it('the desk points to the panel', () => expect(at(false)).toContain('from their panel'));
  it('the phone, which has none, does not', () => {
    const text = at(true);
    expect(text).not.toContain('panel');
    expect(text).toContain('Open a prospect to move them here');
  });
});

describe('an email reads in full', () => {
  it('nothing about a prospect is cut with an ellipsis', () => {
    expect(css).not.toContain('text-overflow');
    expect(bodies('.ch-recm-tile__v')).toContain('overflow-wrap: anywhere');
    expect(bodies('.ch-rec-row__v')).toContain('overflow-wrap: anywhere');
  });
});

describe('the chosen stage and the open row are seen by shape, not only by tint', () => {
  it.each([".ch-rec-pipe .ch-rec-pipe__stage[aria-pressed='true']", "tr.is-on .ch-rec-tb__name::before", ".ch-recm-stages__row[aria-checked='true']"])('%s has a forest edge', (part) => {
    expect(bodies(part)).toMatch(/0 0 0 [24]px var\(--ch-accent-ink\)/);
  });
  it('the phone’s chosen coin has one too', () => {
    expect(bodies('.ch-rec-pipe.is-compact')).toContain('--ch-rec-coin-edge: var(--ch-accent-ink)');
  });
});

describe('loading is the finished page without its unknown words', () => {
  afterEach(() => vi.restoreAllMocks());
  it('keeps the title, the line under it, the stages and the table’s heads', () => {
    const { container } = render(<RecruitingSkeleton />);
    const main = container.querySelector('main')!;
    expect(main.getAttribute('aria-busy')).toBe('true');
    expect(main.getAttribute('aria-label')).toBe('Loading recruiting');
    expect(main.dataset.chCode).toBe('CH-14401');
    for (const words of ['Recruiting', 'Prospects you’re following, from first look to commitment.', 'Pipeline', 'Next step', 'Updated', ...CH_STAGES.map((s) => s.label)]) expect(main.textContent).toContain(words);
  });
  it('draws the loaded page’s own parts', () => {
    const { container } = render(<RecruitingSkeleton />);
    for (const part of ['.ch-rec-top .ch-rec-up-next .ch-rec-un__row', '.ch-rec-top .ch-rec-cls .ch-rec-cl__row', '.ch-rec-top .ch-rec-season .ch-rec-cal', '.ch-tile.ch-rec-pipe .ch-rec-pipe__stage', '.ch-rec-body .ch-rec-tb tbody tr', '.ch-rec-panel .ch-rec-panel__top', '.ch-recm-page .ch-rec-up-next', '.ch-recm-pair .ch-rec-cls', '.ch-recm-pair .ch-rec-season', '.ch-rec-pipe.is-compact .ch-rec-pipe__stage', '.ch-recm-count', '.ch-recm-list .ch-recm-row']) {
      expect(container.querySelector(part), part).not.toBeNull();
    }
  });
  it('has nothing to press', () => {
    render(<RecruitingSkeleton />);
    expect(screen.queryAllByRole('button')).toEqual([]);
  });
});
