import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('../../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/golf/dashboard/coachhelm', useSearchParams: () => new URLSearchParams() }));
vi.mock('../../../../lib/use-phone', () => ({ useChPhone: () => false, CH_PHONE_QUERY: '(max-width: 820px), (max-height: 500px) and (pointer: coarse)' }));
vi.mock('../../../../shell/nav', async (orig) => ({ ...(await orig<typeof import('../../../../shell/nav')>()), rebuiltHref: (href: string) => href }));
vi.mock('@/app/golf/actions/development', () => ({ acceptFocusArea: vi.fn(), createFocusAreaFromInsightV2: vi.fn(), declineFocusArea: vi.fn() }));
vi.mock('@/app/golf/actions/insights-feed', () => ({ dismissInsight: vi.fn(), reactivateInsight: vi.fn() }));
vi.mock('@/app/golf/actions/coachhelm-corrections', () => ({ recordCoachHelmCorrection: vi.fn(async () => ({ ok: true })) }));

import { previewPlayerWeek } from '../../../../preview/fixtures-coachhelm-player-file';
import { ToastProvider } from '../../../../ui/Toast';
import { YourWeek } from '../YourWeek';
import '../../../../__tests__/dialog-polyfill';

const Wrap = ({ children }: { children: ReactNode }) => (
  <LazyMotion features={domAnimation}>
    <ToastProvider>{children}</ToastProvider>
  </LazyMotion>
);

beforeAll(() => {
  Element.prototype.animate = vi.fn(() => ({ cancel: () => {}, finished: Promise.resolve() })) as unknown as Element['animate'];
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

// Prod audit 2026-11-15, PL-CH-01, PL-CH-02, PL-CH-04, PL-CH-05: Your week says which state it is in. Off is not a failure, and a part
// whose read failed says so in its own slot instead of vanishing or reading as "no focus".
describe('Your week’s states', () => {
  it('PL-CH-01 off for the player: the off state with the coach’s reason, and no Try again', () => {
    render(<YourWeek load={{ status: 'off', reason: 'Off during finals' }} />, { wrapper: Wrap });
    expect(screen.getByText('CoachHelm is off for your team')).toBeTruthy();
    expect(document.body.textContent).toContain('Off during finals');
    expect(document.body.textContent).not.toMatch(/Couldn’t load/);
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('a failed load keeps the failure card and its Try again', () => {
    render(<YourWeek load={{ status: 'failed' }} />, { wrapper: Wrap });
    expect(screen.getByRole('alert').textContent).toMatch(/Your CoachHelm didn’t load/) // #2910: load titles read “[Thing] didn’t load”;
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it('CH-C6 says over the reads that CoachHelm is AI and can be wrong', () => {
    render(<YourWeek load={{ status: 'ready', data: previewPlayerWeek('default') }} />, { wrapper: Wrap });
    const line = screen.getByText('CoachHelm is AI and can be wrong. Check the numbers behind a read.');
    expect(line.compareDocumentPosition(document.querySelector('.ch-tile')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('one failed part says so in its own card, with its own Try again', () => {
    const data = previewPlayerWeek('default');
    render(<YourWeek load={{ status: 'ready', data: { ...data, failed: { sg: true } } }} />, { wrapper: Wrap });
    const card = within(screen.getByRole('region', { name: 'Where the strokes go, and your last rounds' }));
    fireEvent.click(card.getByRole('button', { name: 'Try again' }));
    expect(router.refresh).toHaveBeenCalledTimes(1);
    expect(document.querySelector('[data-ch-code="CH-1209"]')).toBeNull();
  });

  it('with no read at the top, the empty plan never points at one', () => {
    const data = previewPlayerWeek('default');
    const at = (feat: typeof data.cards.feat) => {
      render(<YourWeek load={{ status: 'ready', data: { ...data, cards: { ...data.cards, feat, plan: null } } }} />, { wrapper: Wrap });
      const text = document.querySelector('.ch-hf-start')?.textContent;
      cleanup();
      return text;
    };
    expect(at(data.cards.feat)).toContain('start with the one at the top');
    expect(at(null)).toBe('Your coach sets your focus from a read.');
  });

  // Two or more: the page says which, once, with the one Try again (docs/clubhouse/SCREEN-RECIPE.md), and each card keeps its place.
  it('PL-CH-02, PL-CH-04 failed strokes gained, field and focus reads each say so in their card, under one Try again that names them', () => {
    const data = previewPlayerWeek('default');
    render(<YourWeek load={{ status: 'ready', data: { ...data, failed: { sg: true, field: true, plan: true } } }} />, { wrapper: Wrap });
    const failed = [...document.querySelectorAll('[data-ch-code="CH-13761"]')].map((n) => n.closest('section')!.querySelector('h2')!.textContent);
    expect(failed.sort()).toEqual(['Last round in context', 'Where the strokes go, and your last rounds', 'Your plan']);
    const notice = document.querySelector('[data-ch-code="CH-1209"]') as HTMLElement;
    for (const part of ['Your plan', 'Last round in context', 'Where the strokes go']) expect(notice.textContent?.toLowerCase()).toContain(part.toLowerCase());
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it('PL-CH-05 one round reads "1 round"', () => {
    const data = previewPlayerWeek('default');
    render(<YourWeek load={{ status: 'ready', data: { ...data, rounds: 1, refreshed: null } }} />, { wrapper: Wrap });
    const head = screen.getByRole('main').querySelector('header.ch-hl-h') as HTMLElement;
    expect(head.textContent).toMatch(/1 round(?!s)/);
  });

  it('CH-C42 the page has one title in every state on a desk: loaded, failed and switched off all say Your reads', () => {
    for (const load of [{ status: 'ready', data: previewPlayerWeek('default') }, { status: 'ready', data: previewPlayerWeek('empty') }, { status: 'failed' }, { status: 'off', reason: null }] as const) {
      render(<YourWeek load={load} />, { wrapper: Wrap });
      expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Your reads');
      cleanup();
    }
  });

  it('CH-C47 a proposal waiting beside the focus they accepted can still be answered', () => {
    const data = previewPlayerWeek('default');
    const plan = { ...data.cards.plan!, stage: 'accepted' as const, focusId: 'f-active', since: 'Oct 2' };
    const list = [{ id: 'f-new', title: 'Lag putting', from: null, coachUserId: null }];
    render(<YourWeek load={{ status: 'ready', data: { ...data, cards: { ...data.cards, plan }, proposals: { list, error: false } } }} />, { wrapper: Wrap });
    expect(document.body.textContent).toContain('Your focus since Oct 2');
    const waiting = document.querySelector('[data-ch-hf-waiting]') as HTMLElement;
    expect(waiting.textContent).toContain('Lag putting');
    expect(within(waiting).getByRole('button', { name: /Accept/ })).toBeTruthy();
  });
});
