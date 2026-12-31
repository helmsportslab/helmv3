import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, render } from '@testing-library/react';
import type { ReactElement, ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/golf/dashboard/coachhelm', useSearchParams: () => new URLSearchParams(window.location.search) }));
vi.mock('../../../lib/use-phone', () => ({ useChPhone: () => true, CH_PHONE_QUERY: '(max-width: 820px), (max-height: 500px) and (pointer: coarse)' }));
// The phone's bar is drawn in the shell's own slot, which a page alone doesn't have: keep what the page hands it.
const bar = vi.hoisted(() => ({ back: null as { label: string; onBack: () => void } | null }));
vi.mock('../../../shell/phone-chrome', async (orig) => ({
  ...(await orig<typeof import('../../../shell/phone-chrome')>()),
  PhoneTop: (p: { back?: typeof bar.back }) => ((bar.back = p.back ?? null), null),
}));
vi.mock('../../../shell/nav', async (orig) => ({ ...(await orig<typeof import('../../../shell/nav')>()), rebuiltHref: (href: string) => href }));
vi.mock('@/app/golf/actions/development', () => ({ acceptFocusArea: vi.fn(), createFocusAreaFromInsightV2: vi.fn(), declineFocusArea: vi.fn(), deleteFocusArea: vi.fn() }));
vi.mock('@/app/golf/actions/insights-feed', () => ({ dismissInsight: vi.fn(), reactivateInsight: vi.fn() }));
vi.mock('@/app/golf/actions/coachhelm-corrections', () => ({ recordCoachHelmCorrection: vi.fn() }));
vi.mock('@/app/golf/actions/insights-coachhelm', () => ({ refreshTeamAnalysisAsCoach: vi.fn(), refreshPlayerAnalysisAsCoach: vi.fn() }));
vi.mock('@/app/golf/actions/coachhelm-course-plan', () => ({ getCoursePlan: vi.fn(), getMyCoursePlan: vi.fn(), listCoursePlanCourses: vi.fn(), listMyCoursePlanCourses: vi.fn() }));
vi.mock('@/app/golf/actions/v3/intent', () => ({ setIntent: vi.fn() }));

import { BRIEF_FROM, COACH_MONDAY_BRIEF_HREF, PLAYER_HELM_HREF, coachBoardFor, playerFileHref, readHref } from '../../../data/coachhelm-views-shape';
import { chTrailLeft, chTrailShown } from '../../../lib/back-to';
import { chNavPath } from '../../../lib/nav-path';
import { previewPlayerFile } from '../../../preview/fixtures-coachhelm-player-file';
import { ToastProvider } from '../../../ui/Toast';
import { FileSkeleton } from '../file/FileSkeleton';
import { PlayerFile } from '../file/PlayerFile';
import { ReadPage } from '../read/ReadPage';
import { ReadSkeleton } from '../read/ReadSkeleton';

/** The phone's Back on the player file and the read page: it never leaves the app, and the page in waiting agrees with the page. */

const Wrap = ({ children }: { children: ReactNode }) => (
  <LazyMotion features={domAnimation}>
    <ToastProvider>{children}</ToastProvider>
  </LazyMotion>
);
let go: ReturnType<typeof vi.spyOn>;
let clock = Date.now();
/** The page showing is `href`; `after`: the page of ours it was opened from, else it was opened from outside the app. */
const at = (href: string, after?: string) => {
  chTrailLeft();
  for (const h of [after, href]) {
    if (!h) continue;
    window.history.pushState({}, '', h);
    const url = new URL(h, window.location.origin);
    chTrailShown(chNavPath(url.pathname, url.search), false);
  }
};
const back = (ui: ReactElement) => {
  bar.back = null;
  render(ui, { wrapper: Wrap });
  const got = bar.back as { label: string; onBack: () => void } | null;
  got?.onBack();
  return got?.label;
};

beforeEach(() => {
  clock += 60_000;
  vi.spyOn(Date, 'now').mockImplementation(() => clock);
  go = vi.spyOn(window.history, 'go').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

const coach = { role: 'coach' as const, playerId: 'pl-eli', name: 'Eli Brandt', first: 'Eli', line: '' };
const FILE = playerFileHref('pl-eli');
const files: Array<[string, ReactElement]> = [
  ['the file', <PlayerFile key="f" load={{ status: 'ready', data: previewPlayerFile('default') }} roster={null} />],
  ['the file that failed', <PlayerFile key="x" load={{ status: 'failed' }} roster={null} />],
  ['the file in waiting', <FileSkeleton key="w" first={null} />],
];
const reads = (who: 'coach' | 'player', from?: typeof BRIEF_FROM): Array<[string, ReactElement]> => [
  ['the read', <ReadPage key="r" load={{ status: 'failed' }} voice={who === 'coach' ? coach : { role: 'player' }} from={from} />],
  ['the read in waiting', <ReadSkeleton key="w" />],
];

describe('Back on the coach’s player file', () => {
  it.each(files)('%s, opened from outside the app, goes to CoachHelm and never out of the app', (_, ui) => {
    at(FILE);
    expect(window.history.length).toBeGreaterThan(1);
    expect(back(ui)).toBe('CoachHelm');
    expect(router.back).not.toHaveBeenCalled();
    expect(go).not.toHaveBeenCalled();
    expect(router.replace).toHaveBeenCalledWith(PLAYER_HELM_HREF.board);
  });
  it.each(files)('%s, opened from the board, steps back to it where it was left', (_, ui) => {
    at(FILE, PLAYER_HELM_HREF.board);
    back(ui);
    expect(go).toHaveBeenCalledWith(-1);
    expect(router.replace).not.toHaveBeenCalled();
  });
});

describe('Back on the read page, loading and loaded', () => {
  it.each(reads('coach'))('%s goes to the board open on this player', (_, ui) => {
    at(readHref('pl-eli', 'i-1'));
    expect(back(ui)).toBe('CoachHelm');
    expect(router.back).not.toHaveBeenCalled();
    expect(router.replace).toHaveBeenCalledWith(coachBoardFor('pl-eli'));
  });
  it.each(reads('coach', BRIEF_FROM))('%s opened from the Monday brief goes back to the brief', (_, ui) => {
    at(readHref('pl-eli', 'i-1', BRIEF_FROM));
    expect(back(ui)).toBe('Monday brief');
    expect(router.replace).toHaveBeenCalledWith(COACH_MONDAY_BRIEF_HREF);
  });
  it.each(reads('player'))('%s, a player’s own, goes to Your reads', (_, ui) => {
    at(readHref(null, 'i-1'));
    expect(back(ui)).toBe('CoachHelm');
    expect(router.back).not.toHaveBeenCalled();
    expect(router.replace).toHaveBeenCalledWith(PLAYER_HELM_HREF.board);
  });
  it.each(reads('coach'))('%s, opened from the board, steps back to it', (_, ui) => {
    at(readHref('pl-eli', 'i-1'), PLAYER_HELM_HREF.board);
    back(ui);
    expect(go).toHaveBeenCalledWith(-1);
    expect(router.push).not.toHaveBeenCalled();
  });
});
