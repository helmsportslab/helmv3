import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The builder route draws RD-001's call sheet for every coach: it replaced the step builder (Blocks, Groups, Drills, Review)
 * outright, with no flag (Nick, 17 Dec 2026: one page per route, no flags on a redesign).
 */

vi.mock('server-only', () => ({}));
vi.mock('next/navigation', () => ({
  redirect: vi.fn(),
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => '/golf/dashboard/practice',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({}) }));
vi.mock('@/lib/auth/session', () => ({ getGolfSessionProfile: async () => ({ role: 'coach', player: null }) }));
vi.mock('../team', () => ({ resolveClubhouseTeam: async () => ({ teamId: 'team-1', role: 'coach' }) }));
vi.mock('../../data/practice-plan', () => ({ loadCoachPlan: vi.fn(), loadPlayerPlan: vi.fn(), loadPlayerPractice: vi.fn(), loadPlanDrills: vi.fn(), loadPlanDrift: async () => [] }));
vi.mock('../../data/practice-home', () => ({ loadCoachPracticeHome: vi.fn(), loadPlayerPracticeHome: vi.fn(), loadPlanForBuilder: vi.fn() }));
vi.mock('../../data/practice-library', () => ({ loadDrill: vi.fn(), loadDrills: vi.fn(), loadGroups: vi.fn(), loadSavedGroups: vi.fn(async () => []), loadTemplates: vi.fn() }));
vi.mock('@/app/golf/actions/practice-plans', () => ({ savePracticePlan: vi.fn(), deletePracticePlan: vi.fn(), copyPlanBody: vi.fn(), recordPracticePlanOpen: vi.fn() }));
vi.mock('@/app/golf/actions/coachhelm-practice-plans', () => ({ savePracticePlanDraft: vi.fn(), undoPracticePlanDraft: vi.fn(), listPlanFolders: async () => ({ folders: [] }) }));
vi.mock('@/app/golf/actions/practice-publish', () => ({ publishPracticePlan: vi.fn() }));
vi.mock('@/app/golf/actions/calendar-events', () => ({ createGolfEvent: vi.fn(), updateGolfEvent: vi.fn() }));
vi.mock('@/app/golf/actions/practice-library', () => ({ createTeamDrill: vi.fn() }));
vi.mock('@/hooks/coachhelm/useCoachHelmChat', () => ({ useCoachHelmChat: () => ({ messages: [], busy: false, error: undefined, send: vi.fn() }) }));
vi.mock('../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('../../lib/use-phone', () => ({ useChPhone: () => false, CH_PHONE_QUERY: '(max-width: 820px)' }));

import { FLAG_REGISTRY } from '@/lib/flags';
import { loadPlanForBuilder } from '../../data/practice-home';
import type { ChBuilderData } from '../../data/practice-home-shape';
import { emptyBody } from '../../screens/practice/builder/builder-model';
import { Builder } from '../../screens/practice/builder/Builder';
import { ToastProvider } from '../../ui/Toast';
import { PracticeBuilderRoute } from '../practice';

const PLAN = '00000000-0000-4000-8000-000000000001';
const ROSTER = [{ id: '11111111-1111-4111-8111-111111111111', name: 'Ava Lind' }];
const data = (over: Partial<ChBuilderData> = {}): ChBuilderData => ({
  planId: PLAN,
  teamId: 'team-1',
  eventId: 'event-1',
  version: 4,
  status: 'draft',
  edited: false,
  title: 'Thursday practice',
  meta: 'Thu, Nov 5 · 2:00 to 5:00 PM',
  dayWord: 'Thursday',
  start: '2026-11-05T19:00:00Z',
  end: '2026-11-05T22:00:00Z',
  zone: 'America/New_York',
  team: 'Demo',
  coaches: ['Coach Lin'],
  roster: ROSTER,
  body: emptyBody('Lakeside', ROSTER.map((r) => r.id), false),
  why: {},
  step: 'blocks',
  activeVariant: 'rain',
  repeatFrom: { id: 'plan-0', title: 'Last Thursday', weekday: 'Thursday' },
  drills: [],
  helperOn: false,
  facts: [],
  ...over,
});
type El = { type: unknown; props: Record<string, unknown> };

beforeEach(() => {
  vi.mocked(loadPlanForBuilder).mockReset().mockResolvedValue({ status: 'ready', data: data() } as never);
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: false, media: q, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn() }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the builder route', () => {
  it('has no flag: the call sheet is the only builder', () => {
    expect(FLAG_REGISTRY.some((f) => f.feature_id === 'clubhouse_practice_call_sheet')).toBe(false);
  });

  it('draws the call sheet with the loader’s data as it came', async () => {
    const el = (await PracticeBuilderRoute({ planId: PLAN })) as unknown as El;
    expect(el.type).toBe(Builder);
    // As it came, with the team's saved groups for "Use saved groups" (PRAC-C40).
    expect(el.props.data).toEqual({ ...data(), savedGroups: [] });
    expect(el.props.focusPublish).toBe(false);
  });

  it('"Review and publish" opens it with focus on Publish', async () => {
    const el = (await PracticeBuilderRoute({ planId: PLAN, step: 'review' })) as unknown as El;
    expect(el.type).toBe(Builder);
    expect(el.props.focusPublish).toBe(true);
  });

  it('renders the call sheet, not the old step builder', async () => {
    const el = (await PracticeBuilderRoute({ planId: PLAN })) as unknown as ReactElement;
    render(
      <LazyMotion features={domAnimation}>
        <div className="ch-root" data-ui="clubhouse">
          <ToastProvider>{el}</ToastProvider>
        </div>
      </LazyMotion>,
    );
    expect(screen.queryByRole('radiogroup', { name: 'Builder step' })).toBeNull();
    expect(screen.getByRole('button', { name: /Add a warm-up/ })).toBeTruthy();
  });
});
