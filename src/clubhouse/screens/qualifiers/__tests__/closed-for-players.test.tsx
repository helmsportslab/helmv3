import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('@/hooks/golf/use-appearance-preferences', () => ({ useAppearancePreferences: () => ({ showAnimations: false, updatePreferences: vi.fn() }) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }), usePathname: () => '/golf/dashboard/qualifiers' }));
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ channel: vi.fn(), removeChannel: vi.fn() }) }));

import { ToastProvider } from '../../../ui/Toast';
import { QualifierDetail } from '../QualifierDetail';
import { QualifiersList } from '../QualifiersList';
import { endedLabel } from '../model';
import { DETAIL_INDEX, previewDetail, previewList } from '../../../preview/fixtures-qualifiers';

afterEach(cleanup);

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
const fakeWrites = () => ({ create: vi.fn(), saveEdit: vi.fn(), saveRules: vi.fn(async () => ({ success: true })), setStatus: vi.fn(async () => ({ success: true })), courses: vi.fn(async () => []), tees: vi.fn(async () => []) });
const dayAfter = (iso: string) => new Date(Date.parse(`${iso.slice(0, 10)}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/**
 * Prod audit 2026-11-15, P1-22 / N13P-51: the Fall Invitational Qualifier still read Active, "Waiting on 7 rounds", 45 days after its
 * last day, so the player could not tell whether they made the squad. The coach's words stay theirs: they chase the rounds and close it.
 */
describe('a qualifier past its last day, as a player sees it', () => {
  it('the label says it waits on the coach, not on rounds, and never that it is closed', () => {
    expect(endedLabel({ outstanding: 7 }, 'player')).toBe('Waiting on your coach');
    expect(endedLabel({ outstanding: null }, 'player')).toBe('Waiting on your coach');
    expect(endedLabel({ outstanding: 7 })).toBe('Waiting on 7 rounds');
    expect(endedLabel({ outstanding: 7 }, 'coach')).toBe('Waiting on 7 rounds');
  });

  it('on the list it files under Past, not final yet, with that label; the coach still sees it under Active', () => {
    const player = previewList('player');
    const live = player.items.find((i) => i.status === 'in_progress')!;
    const today = dayAfter([...player.items.map((i) => i.endDate ?? '')].sort().at(-1)!);
    wrap(<QualifiersList data={{ ...player, today }} />);
    const past = screen.getByRole('heading', { name: 'Past' }).closest('section')!;
    const card = within(past).getByText(live.name).closest('a')!;
    expect(card.textContent).toContain('Waiting on your coach');
    expect(card.querySelector('.ch-qf-status .ch-badge')!.textContent).toBe('Not final yet');
    expect(document.body.textContent).not.toMatch(/Waiting on \d+ rounds?/);
    expect(screen.queryByRole('heading', { name: 'Active' })).toBeNull();
    cleanup();

    const coach = previewList('coach');
    wrap(<QualifiersList data={{ ...coach, today }} />);
    const active = screen.getByRole('heading', { name: 'Active' }).closest('section')!;
    expect(within(active).getByText(coach.items.find((i) => i.status === 'in_progress')!.name)).toBeTruthy();
    expect(document.body.textContent).not.toContain('Waiting on your coach');
  });

  it('on its page it reads Not final yet, and the coach reads Needs closing with the rounds it waits on', () => {
    for (const [role, word, detail] of [['player', 'Not final yet', 'Waiting on your coach'], ['coach', 'Needs closing', 'Waiting on ']] as const) {
      const d = previewDetail(DETAIL_INDEX.live!, role);
      wrap(<QualifierDetail data={{ ...d, today: dayAfter(d.endDate!) }} writes={fakeWrites()} live={false} />);
      const pill = document.querySelector('.ch-qf-status')!;
      expect(pill.querySelector('.ch-badge')!.textContent).toBe(word);
      expect(pill.textContent).toContain(detail);
      cleanup();
    }
  });

  it('one that starts today and has not begun reads Today; the day before, Upcoming', () => {
    const list = previewList('coach');
    const next = list.items.find((i) => i.status === 'upcoming')!;
    const word = () => (screen.getByRole('heading', { level: 3, name: next.name }).closest('a') as HTMLElement).querySelector('.ch-qf-status')!.textContent;
    wrap(<QualifiersList data={{ ...list, today: next.startDate }} />);
    expect(word()).toBe('Today');
    cleanup();
    wrap(<QualifiersList data={list} />);
    expect(word()).toBe('Upcoming');
  });

  it('before its last day is over, a player still sees it live under Active', () => {
    const player = previewList('player');
    const live = player.items.find((i) => i.status === 'in_progress')!;
    wrap(<QualifiersList data={{ ...player, today: live.startDate }} />);
    const active = screen.getByRole('heading', { name: 'Active' }).closest('section')!;
    expect(within(active).getByText(live.name)).toBeTruthy();
    expect(document.body.textContent).not.toContain('Waiting on your coach');
  });
});
