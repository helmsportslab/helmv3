import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/golf/dashboard/coachhelm', useSearchParams: () => new URLSearchParams() }));
vi.mock('../lib/use-phone', () => ({ useChPhone: () => false, CH_PHONE_QUERY: '(max-width: 820px), (max-height: 500px) and (pointer: coarse)' }));
vi.mock('../shell/nav', async (orig) => ({ ...(await orig<typeof import('../shell/nav')>()), rebuiltHref: (href: string) => href }));
vi.mock('@/app/golf/actions/development', () => ({ acceptFocusArea: vi.fn(), createFocusAreaFromInsightV2: vi.fn(), declineFocusArea: vi.fn() }));
vi.mock('@/app/golf/actions/insights-feed', () => ({ dismissInsight: vi.fn(), reactivateInsight: vi.fn() }));
vi.mock('@/app/golf/actions/coachhelm-corrections', () => ({ recordCoachHelmCorrection: vi.fn(async () => ({ ok: true })) }));
vi.mock('@/app/golf/actions/insights-coachhelm', () => ({ refreshTeamAnalysisAsCoach: vi.fn() }));
vi.mock('@/app/golf/actions/coachhelm-course-plan', () => ({ getCoursePlan: vi.fn(), getMyCoursePlan: vi.fn(), listCoursePlanCourses: vi.fn(), listMyCoursePlanCourses: vi.fn() }));
vi.mock('@/app/golf/actions/v3/intent', () => ({ setIntent: vi.fn() }));

import './dialog-polyfill';
import { previewPlayerFile, previewPlayerWeek } from '../preview/fixtures-coachhelm-player-file';
import { PlayerFile } from '../screens/coachhelm/file/PlayerFile';
import { YourWeek } from '../screens/coachhelm/file/YourWeek';
import { ToastProvider } from '../ui/Toast';

const Wrap = ({ children }: { children: ReactNode }) => (
  <LazyMotion features={domAnimation}>
    <ToastProvider>{children}</ToastProvider>
  </LazyMotion>
);

beforeAll(() => {
  Element.prototype.animate = vi.fn(() => ({ cancel: () => {}, finished: Promise.resolve() })) as unknown as Element['animate'];
});
afterEach(cleanup);

/**
 * GAP-S-23: a player with no rounds gets the shared EmptyState (CH-13386), never a hand-rolled "No rounds yet" block. The
 * coach's player file offers to message the player; the player's own week goes to Rounds.
 */
describe('CH-13386 CoachHelm with no rounds yet', () => {
  it('a coach’s player file: the shared empty state with Message {first}', () => {
    const data = previewPlayerFile('empty');
    render(<PlayerFile load={{ status: 'ready', data }} roster={null} />, { wrapper: Wrap });
    const empty = document.querySelector('[data-ch-code="CH-13386"]') as HTMLElement;
    expect(empty).not.toBeNull();
    expect(empty.textContent).toMatch(/No rounds yet.*Reads start after 4 full rounds in the last 90 days\./);
    expect(screen.getByRole('link', { name: `Message ${data.head.first}` })).toBeTruthy();
  });

  it('the player’s Your week: the same words, with Go to Rounds', () => {
    render(<YourWeek load={{ status: 'ready', data: previewPlayerWeek('empty') }} />, { wrapper: Wrap });
    const empty = document.querySelector('[data-ch-code="CH-13386"]') as HTMLElement;
    expect(empty).not.toBeNull();
    expect(empty.textContent).toMatch(/No rounds yet.*Reads start after 4 full rounds in the last 90 days\./);
    expect(screen.getByRole('link', { name: 'Go to Rounds' }).getAttribute('href')).toBe('/golf/dashboard/rounds');
  });
});

describe('CH-C34 no read to lead the page: each reason has its own words', () => {
  const file = (state: string) => {
    render(<PlayerFile load={{ status: 'ready', data: previewPlayerFile(state) }} roster={null} />, { wrapper: Wrap });
    return document.querySelector('[data-ch-noreads]') as HTMLElement;
  };

  it('rounds in and nothing open: never told that reads start after four rounds', () => {
    const card = file('clear');
    expect(card.dataset.chNoreads).toBe('clear');
    expect(card.textContent).toContain('No open reads');
    expect(document.body.textContent).not.toMatch(/Reads start after|No reads yet/);
    expect(card.querySelector('.prog')).toBeNull();
  });

  it('rounds on file but too few lately: says so, with the count and the last round', () => {
    const card = file('resting');
    expect(card.dataset.chNoreads).toBe('resting');
    expect(card.textContent).toContain('No new reads right now');
    expect(card.textContent).toContain('1 of 4 rounds that count');
    expect(card.textContent).toContain('Last round Jul 30');
  });

  it('a count that did not load names no number', () => {
    const data = { ...previewPlayerFile('clear'), progress: null };
    render(<PlayerFile load={{ status: 'ready', data }} roster={null} />, { wrapper: Wrap });
    const card = document.querySelector('[data-ch-noreads]') as HTMLElement;
    expect(card.dataset.chNoreads).toBe('unknown');
    expect(document.body.textContent).not.toMatch(/Reads start after \d/);
  });
});

describe('CH-C30 and CH-C25 on the player file', () => {
  it('reads from before a break carry one line over the list, and none while the player is playing', () => {
    render(<PlayerFile load={{ status: 'ready', data: previewPlayerFile('oldreads') }} roster={null} />, { wrapper: Wrap });
    expect(document.querySelector('.ch-hf-from')?.textContent).toBe('From last season');
    cleanup();
    render(<PlayerFile load={{ status: 'ready', data: previewPlayerFile('default') }} roster={null} />, { wrapper: Wrap });
    expect(document.querySelector('.ch-hf-from')).toBeNull();
  });

  it('the track record says what got worse', () => {
    render(<PlayerFile load={{ status: 'ready', data: previewPlayerFile('default') }} roster={null} />, { wrapper: Wrap });
    expect(document.body.textContent).toContain('Got worse');
  });
});
