import { LazyMotion, domAnimation } from 'motion/react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GolfUserData } from '@/contexts/golf-user-context';

vi.mock('../../lib/sign-out', () => ({ chSignOut: vi.fn() }));
vi.mock('../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), back: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }), usePathname: () => '/golf/dashboard' }));
vi.mock('@/hooks/golf/use-appearance-preferences', () => ({ useAppearancePreferences: () => ({ showAnimations: false, updatePreferences: vi.fn() }) }));
vi.mock('@/contexts/notification-badge-context', () => ({
  useNotificationBadges: () => ({ notificationsUnread: 0, calendarNotifications: 0, messages: 0, announcements: 0, tasks: 0, travel: 0, refetch: vi.fn() }),
}));
vi.mock('@/app/golf/actions/team-switcher', () => ({ setActiveTeam: vi.fn() }));

import { ToastProvider } from '../../ui/Toast';
import { Sidebar } from '../Sidebar';
import { previewTopBarFlags } from '../top-bar-flags';
import { FLAG_REGISTRY } from '@/lib/flags';
import type { ChShellData } from '../../data/shell';
import type { ChTeamSwitch } from '../team-switch';

const coach = { role: 'coach', name: 'Maya Reyes', teamName: 'Varsity' } as unknown as GolfUserData;
const two: ChTeamSwitch = { activeId: 't1', choices: [{ id: 't1', label: 'Varsity' }, { id: 't2', label: 'Varsity Women' }] };

function mount({ on, teamSwitch = null, school = null, user = coach, folded = false }: { on: boolean; teamSwitch?: ChTeamSwitch | null; school?: string | null; user?: GolfUserData; folded?: boolean }) {
  const shell = { pendingJoinRequests: null, viewerIsHeadCoach: true, topBar: { teamSwitcher: on }, teamSchool: school } as unknown as ChShellData;
  return render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse">
          <div className="ch-app" data-ch-rail={folded ? 'folded' : undefined}>
            <Sidebar userData={user} shell={shell} pathname="/golf/dashboard" teamSwitch={teamSwitch} folded={folded} />
          </div>
        </div>
      </ToastProvider>
    </LazyMotion>,
  );
}

afterEach(cleanup);

describe('Top bar part A: the Team switcher (flag clubhouse_topbar_team_switcher)', () => {
  it('ships off: the flag is registered off in every environment', () => {
    const flag = FLAG_REGISTRY.find((f) => f.feature_id === 'clubhouse_topbar_team_switcher');
    expect(flag).toBeDefined();
    expect(flag?.default).toBe(false);
    expect(flag?.environment).toEqual({ production: false, preview: false, development: false });
  });

  it('flag off: today’s sidebar, the frosted brand and the switch heading the Team group', () => {
    const { container } = mount({ on: false, teamSwitch: two, school: 'Demo University Golf' });
    expect(container.querySelector('.ch-brand--team')).toBeNull();
    expect(container.querySelector('.ch-teamswitch')).toBeNull();
    expect(container.querySelector('.ch-brand .ch-brand__line')).not.toBeNull();
    expect(container.querySelector('.ch-nav__team--switch')).not.toBeNull();
    expect(container.textContent).not.toContain('Demo University Golf');
  });

  it('flag on: the brass Glyph, the team and the school head the sidebar, and the switch lives there once', () => {
    const { container } = mount({ on: true, teamSwitch: two, school: 'Demo University Golf' });
    const head = container.querySelector('.ch-brand--team')!;
    expect(head.querySelector('.ch-helm-glyph')).not.toBeNull();
    const button = screen.getByRole('button', { name: 'Varsity. Switch team' });
    expect(head.contains(button)).toBe(true);
    expect(button.textContent).toContain('Demo University Golf');
    expect(button.getAttribute('aria-haspopup')).toBe('listbox');
    // The Team group is a plain heading now: no second switch.
    expect(container.querySelector('.ch-nav__team--switch')).toBeNull();
    expect(Array.from(container.querySelectorAll('.ch-nav__section')).map((e) => e.textContent)).toContain('Team');
    act(() => void fireEvent.click(button));
    expect(screen.getByRole('listbox', { name: 'Switch team' })).toBeTruthy();
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Varsity', 'Varsity Women']);
  });

  it('one team: the Glyph and the team still sit together, with no chevron and no button', () => {
    const { container } = mount({ on: true, school: 'Demo University Golf' });
    const head = container.querySelector('.ch-teamswitch--one')!;
    expect(head).not.toBeNull();
    expect(head.tagName).toBe('DIV');
    expect(head.querySelector('.ch-helm-glyph')).not.toBeNull();
    expect(head.querySelector('.ch-teamswitch__chev')).toBeNull();
    expect(head.textContent).toBe('VarsityDemo University Golf');
    expect(screen.queryByRole('button', { name: /Switch team/ })).toBeNull();
  });

  it('missing data: no school line without a school, and today’s brand without a team name', () => {
    const { container, unmount } = mount({ on: true, teamSwitch: two });
    expect(container.querySelector('.ch-teamswitch small')).toBeNull();
    unmount();
    const noTeam = mount({ on: true, user: { ...coach, teamName: undefined } as GolfUserData });
    expect(noTeam.container.querySelector('.ch-brand--team')).toBeNull();
    expect(noTeam.container.querySelector('.ch-brand .ch-brand__line')).not.toBeNull();
  });

  it('the Glyph is decorative beside the words, so the switch is named by the team', () => {
    const { container } = mount({ on: true, teamSwitch: two });
    expect(container.querySelector('.ch-helm-glyph')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('the Glyph draws its dimples as holes in one path: no mask ids to collide, no colour written in', () => {
    const { container } = mount({ on: true, teamSwitch: two });
    const glyph = container.querySelector('.ch-helm-glyph')!;
    expect(glyph.querySelector('mask')).toBeNull();
    const ball = glyph.querySelector('path')!;
    expect(ball.getAttribute('fill-rule')).toBe('evenodd');
    expect(ball.getAttribute('fill')).toBe('currentColor');
    // The ball and its five dimples: six circles in one path.
    expect(ball.getAttribute('d')!.match(/M/g)).toHaveLength(6);
  });

  it('the preview override turns part A on only when asked', () => {
    expect(previewTopBarFlags(undefined)).toBeUndefined();
    expect(previewTopBarFlags('team')).toMatchObject({ teamSwitcher: true });
    expect(previewTopBarFlags('all')).toMatchObject({ teamSwitcher: true });
    expect(previewTopBarFlags('phone')).toMatchObject({ teamSwitcher: false });
  });

  it('every rule in top-bar.css is scoped to markup only a top bar flag draws', () => {
    const css = readFileSync(join(__dirname, '../../styles/top-bar.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const selectors = css
      .split('}')
      .map((block) => block.split('{')[0]?.trim() ?? '')
      .filter((s) => s && !s.startsWith('@'));
    const scoped = /ch-brand--team|ch-teamswitch|ch-topbar__lead|ch-topbar__rail|ch-topbar__sep|ch-topbar__find|ch-topbar__search--wide|ch-topbar__group|ch-menubtn__slice/;
    for (const s of selectors) expect(s, s).toMatch(scoped);
  });

  it('the brass Glyph token is the spec’s brass', () => {
    const tokens = readFileSync(join(__dirname, '../../styles/tokens.css'), 'utf8');
    expect(tokens).toMatch(/--ch-brass-glyph: #d9b66e;/);
  });
});

describe('Top bar part A: hit areas', () => {
  it('the bar’s toggle and field are drawn at 36 and reach 44 (4px past each edge)', () => {
    const css = readFileSync(join(__dirname, '../../styles/top-bar.css'), 'utf8');
    expect(css).toMatch(/\.ch-topbar__rail \{[^}]*width: 36px;[^}]*height: 36px;/);
    expect(css).toMatch(/\.ch-topbar__rail::after,\s*\.ch-topbar__search\.ch-topbar__search--wide::after \{[^}]*inset: calc\(-1 \* var\(--ch-space-1\)\);/);
    // The switcher itself is 52 tall and the sidebar's width: over 44 both ways.
    expect(css).toMatch(/\.ch-teamswitch \{[^}]*height: calc\(var\(--ch-space-12\) \+ var\(--ch-space-1\)\);/);
  });
});
