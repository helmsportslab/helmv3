import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../../../../__tests__/dialog-polyfill';

vi.mock('../../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('@/hooks/golf/use-appearance-preferences', () => ({ useAppearancePreferences: () => ({ showAnimations: false, updatePreferences: vi.fn() }) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }), usePathname: () => '/golf/dashboard/qualifiers' }));
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ channel: vi.fn(), removeChannel: vi.fn() }) }));
vi.mock('@/app/golf/actions/qualifier-actions', () => ({ createGolfQualifier: vi.fn(), setQualifierRoundCourses: vi.fn(), updateGolfQualifierDetails: vi.fn(), updateQualifierStatus: vi.fn() }));
vi.mock('@/app/golf/actions/qualifier-setup', () => ({ setQualifierEntrants: vi.fn(), setQualifierSquadSize: vi.fn() }));

import { ToastProvider } from '../../../../ui/Toast';
import { QualifierDetail } from '../../QualifierDetail';
import { insightsOf, widgetsOf } from '../derive';
import { DETAIL_INDEX, previewDetail } from '../../../../preview/fixtures-qualifiers';

const PHONE = '(max-width: 820px), (max-height: 500px) and (pointer: coarse)';
const real = window.matchMedia;
beforeEach(() => {
  window.matchMedia = ((q: string) => ({ ...real(q), matches: q === PHONE })) as typeof window.matchMedia;
});
afterEach(() => {
  window.matchMedia = real;
  cleanup();
});

const wrap = (node: ReactNode) =>
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse">
          {node}
        </div>
      </ToastProvider>
    </LazyMotion>,
  );
const writes = () => ({ create: vi.fn(), saveEdit: vi.fn(), saveRules: vi.fn(async () => ({ success: true })), setStatus: vi.fn(async () => ({ success: true })), courses: vi.fn(async () => []), tees: vi.fn(async () => []) });
const live = () => previewDetail(DETAIL_INDEX.live!, 'coach');
const closed = () => previewDetail(DETAIL_INDEX.completed!, 'coach');


const text = (el: Element) => el.textContent!.replace(/\s+/g, ' ').trim();

describe('the board v2 widgets and Insights card (flag clubhouse_qualifier_board_v2)', () => {
  it('flag off: neither is drawn', () => {
    wrap(<QualifierDetail data={live()} writes={writes()} live={false} />);
    expect(document.querySelector('.ch-qv2-widgets')).toBeNull();
    expect(document.querySelector('.ch-qv2-ins-card')).toBeNull();
  });

  it('live: three tiles, the words and figures widgetsOf derives from the board', () => {
    const data = live();
    wrap(<QualifierDetail data={data} writes={writes()} live={false} boardV2 />);
    const w = widgetsOf(data.board!, 'in_progress', [], data.id, Date.now())!;
    const tiles = [...document.querySelectorAll('.ch-qv2-widget')];
    expect(tiles.map((t) => [t.querySelector('.ch-qv2-widget__k')!.textContent, t.querySelector('.ch-qv2-widget__v')!.textContent, t.querySelector('.ch-qv2-widget__s')!.textContent])).toEqual(
      [w.first, w.second, w.third].map((t) => [t.label, t.value, t.sub]),
    );
    expect(w.first.label).toBe('On course');
  });

  it('concluded: Won by, Low round and Improved', () => {
    const data = closed();
    wrap(<QualifierDetail data={data} writes={writes()} live={false} boardV2 />);
    expect([...document.querySelectorAll('.ch-qv2-widget__k')].map(text)).toEqual(['Won by', 'Low round', 'Improved']);
  });

  it('hidden until two players have a completed round', () => {
    const data = live();
    data.board!.rows = data.board!.rows.map((r, i) => (i === 0 ? r : { ...r, played: 0, rounds: [] }));
    wrap(<QualifierDetail data={data} writes={writes()} live={false} boardV2 />);
    expect(document.querySelector('.ch-qv2-widgets')).toBeNull();
  });

  it('Insights: the first sentence always shows; the rest sit folded, inert, under "N more"', async () => {
    const data = live();
    wrap(<QualifierDetail data={data} writes={writes()} live={false} boardV2 />);
    const list = insightsOf(data.board!, 'in_progress', data.numRounds, [], data.id, Date.now());
    expect(list.length).toBeGreaterThan(1);
    const card = document.querySelector<HTMLElement>('.ch-qv2-ins-card')!;
    expect(text(card.querySelector('.ch-qv2-ins-card__n')!)).toBe(String(list.length));
    const shown = card.querySelector('.ch-qv2-ins-card > .ch-qv2-ins-list')!;
    expect(text(shown)).toBe(list[0]!.segments.map((p) => p.text).join(''));
    const fold = card.querySelector<HTMLElement>('.ch-qv2-fold')!;
    const toggle = card.querySelector<HTMLElement>('button.ch-qv2-ins-card__h')!;
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(text(toggle)).toContain(`${list.length - 1} more`);
    expect(fold.hasAttribute('inert')).toBe(true);
    await userEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(text(toggle)).toContain('Show less');
    expect(fold.hasAttribute('inert')).toBe(false);
    expect([...fold.querySelectorAll('.ch-qv2-ins')].map(text)).toEqual(list.slice(1).map((i) => i.segments.map((p) => p.text).join('')));
    await userEvent.click(toggle);
    expect(fold.hasAttribute('inert')).toBe(true);
  });

  it('the open state is kept for the qualifier while the page lives, and not for another qualifier', async () => {
    const data = live();
    const first = wrap(<QualifierDetail data={data} writes={writes()} live={false} boardV2 />);
    await userEvent.click(document.querySelector<HTMLElement>('button.ch-qv2-ins-card__h')!);
    first.unmount();
    wrap(<QualifierDetail data={data} writes={writes()} live={false} boardV2 />);
    const toggle = document.querySelector<HTMLElement>('button.ch-qv2-ins-card__h')!;
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    cleanup();
    wrap(<QualifierDetail data={{ ...data, id: 'another-qualifier' }} writes={writes()} live={false} boardV2 />);
    expect(document.querySelector('button.ch-qv2-ins-card__h')!.getAttribute('aria-expanded')).toBe('false');
    cleanup();
    wrap(<QualifierDetail data={data} writes={writes()} live={false} boardV2 />);
    await userEvent.click(document.querySelector<HTMLElement>('button.ch-qv2-ins-card__h')!);
    expect(document.querySelector('button.ch-qv2-ins-card__h')!.getAttribute('aria-expanded')).toBe('false');
  });

  it('a lone insight has no toggle and no fold', () => {
    const data = closed();
    const list = insightsOf(data.board!, 'completed', data.numRounds, [], data.id, Date.now());
    expect(list).toHaveLength(1);
    wrap(<QualifierDetail data={data} writes={writes()} live={false} boardV2 />);
    const card = document.querySelector<HTMLElement>('.ch-qv2-ins-card')!;
    expect(card.querySelector('button')).toBeNull();
    expect(card.querySelector('.ch-qv2-fold')).toBeNull();
    expect(text(card)).toContain('won by');
  });
});
