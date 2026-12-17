import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * RD-001's call sheet ships behind clubhouse_practice_call_sheet, off everywhere: the builder route draws today's step builder
 * (LegacyBuilder) while the flag is off and the call sheet (Builder) only once it is on. The flag is read on the server, in the route.
 */
const state = vi.hoisted(() => ({ callSheet: false }));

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
vi.mock('@/lib/flags', async (orig) => ({
  ...(await orig<typeof import('@/lib/flags')>()),
  isFlagEnabled: (id: string) => (id === 'clubhouse_practice_call_sheet' ? state.callSheet : false),
}));
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({}) }));
vi.mock('@/lib/auth/session', () => ({ getGolfSessionProfile: async () => ({ role: 'coach', player: null }) }));
vi.mock('../team', () => ({ resolveClubhouseTeam: async () => ({ teamId: 'team-1', role: 'coach' }) }));
vi.mock('../../data/practice-plan', () => ({ loadCoachPlan: vi.fn(), loadPlayerPlan: vi.fn(), loadPlayerPractice: vi.fn(), loadPlanDrills: vi.fn(), loadPlanDrift: async () => [] }));
vi.mock('../../data/practice-home', () => ({ loadCoachPracticeHome: vi.fn(), loadPlayerPracticeHome: vi.fn(), loadPlanForBuilder: vi.fn() }));
vi.mock('../../data/practice-library', () => ({ loadDrill: vi.fn(), loadDrills: vi.fn(), loadGroups: vi.fn(), loadTemplates: vi.fn() }));
vi.mock('@/app/golf/actions/practice-plans', () => ({ savePracticePlan: vi.fn(), deletePracticePlan: vi.fn(), copyPlanBody: vi.fn(), recordPracticePlanOpen: vi.fn() }));
vi.mock('@/app/golf/actions/coachhelm-practice-plans', () => ({ savePracticePlanDraft: vi.fn(), undoPracticePlanDraft: vi.fn(), listPlanFolders: async () => ({ folders: [] }) }));
vi.mock('@/app/golf/actions/practice-publish', () => ({ publishPracticePlan: vi.fn() }));
vi.mock('@/app/golf/actions/calendar-events', () => ({ createGolfEvent: vi.fn(), updateGolfEvent: vi.fn() }));
vi.mock('@/app/golf/actions/practice-library', () => ({ createTeamDrill: vi.fn() }));
vi.mock('@/hooks/coachhelm/useCoachHelmChat', () => ({ useCoachHelmChat: () => ({ messages: [], busy: false, error: undefined, send: vi.fn() }) }));
vi.mock('../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('../../lib/use-phone', () => ({ useChPhone: () => false, CH_PHONE_QUERY: '(max-width: 820px)' }));

import { evaluateFlag, FLAG_REGISTRY } from '@/lib/flags';
import { loadPlanForBuilder } from '../../data/practice-home';
import type { ChBuilderData } from '../../data/practice-home-shape';
import { emptyBody } from '../../screens/practice/builder/builder-model';
import { Builder } from '../../screens/practice/builder/Builder';
import { LegacyBuilder } from '../../screens/practice/builder/LegacyBuilder';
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
  // What the call sheet's loader adds: today's builder takes the same data and never reads them.
  activeVariant: 'rain',
  repeatFrom: { id: 'plan-0', title: 'Last Thursday', weekday: 'Thursday' },
  drills: [],
  helperOn: false,
  facts: [],
  ...over,
});
type El = { type: unknown; props: Record<string, unknown> };

beforeEach(() => {
  state.callSheet = false;
  vi.mocked(loadPlanForBuilder).mockReset().mockResolvedValue({ status: 'ready', data: data() } as never);
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: false, media: q, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn() }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('clubhouse_practice_call_sheet in the registry', () => {
  it('is a release flag, off in production, preview and development', () => {
    const flag = FLAG_REGISTRY.find((f) => f.feature_id === 'clubhouse_practice_call_sheet');
    expect(flag).toMatchObject({ type: 'release', status: 'active', default: false, environment: { production: false, preview: false, development: false } });
    for (const environment of ['production', 'preview', 'development'] as const) {
      expect(evaluateFlag('clubhouse_practice_call_sheet', { environment, skipTelemetry: true, now: new Date('2026-12-17T12:00:00Z') }).value).toBe(false);
    }
  });
});

describe('the builder route', () => {
  it('flag off: today’s step builder, with the loader’s data as it came', async () => {
    const el = (await PracticeBuilderRoute({ planId: PLAN })) as unknown as El;
    expect(el.type).toBe(LegacyBuilder);
    expect(el.props.data).toEqual(data());
    expect(el.props).not.toHaveProperty('focusPublish');
  });

  it('flag off: "Review and publish" opens today’s builder on its Review step', async () => {
    const el = (await PracticeBuilderRoute({ planId: PLAN, step: 'review' })) as unknown as El;
    expect(el.type).toBe(LegacyBuilder);
    expect((el.props.data as ChBuilderData).step).toBe('review');
  });

  it('flag on: the call sheet, with focus on Publish for "Review and publish"', async () => {
    state.callSheet = true;
    const el = (await PracticeBuilderRoute({ planId: PLAN, step: 'review' })) as unknown as El;
    expect(el.type).toBe(Builder);
    expect(el.props.data).toEqual(data());
    expect(el.props.focusPublish).toBe(true);
  });

  it('flag off draws today’s builder: its Blocks, Groups, Drills and Review steps, over the call sheet’s data', async () => {
    const el = (await PracticeBuilderRoute({ planId: PLAN })) as unknown as ReactElement;
    render(
      <LazyMotion features={domAnimation}>
        <div className="ch-root" data-ui="clubhouse">
          <ToastProvider>{el}</ToastProvider>
        </div>
      </LazyMotion>,
    );
    const steps = screen.getByRole('radiogroup', { name: 'Builder step' });
    for (const step of ['Blocks', 'Groups', 'Drills', 'Review']) expect(steps.textContent).toContain(step);
    expect(screen.getByText('Start with a warm-up')).toBeTruthy();
  });
});
