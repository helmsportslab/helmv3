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
import type { ChShellData } from '../../data/shell';
import type { ChTeamSwitch } from '../team-switch';

const coach = { role: 'coach', name: 'Maya Reyes', teamName: 'Varsity' } as unknown as GolfUserData;
const two: ChTeamSwitch = { activeId: 't1', choices: [{ id: 't1', label: 'Varsity' }, { id: 't2', label: 'Varsity Women' }] };

function mount({ teamSwitch = null, school = null, user = coach, folded = false }: { teamSwitch?: ChTeamSwitch | null; school?: string | null; user?: GolfUserData; folded?: boolean }) {
  const shell = { pendingJoinRequests: null, viewerIsHeadCoach: true, teamSchool: school } as unknown as ChShellData;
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

describe('Top bar part A: the Team switcher', () => {
  it('the brass Glyph, the team and the school head the sidebar, and the switch lives there once', () => {
    const { container } = mount({ teamSwitch: two, school: 'Demo University Golf' });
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
    const { container } = mount({ school: 'Demo University Golf' });
    const head = container.querySelector('.ch-teamswitch--one')!;
    expect(head).not.toBeNull();
    expect(head.tagName).toBe('DIV');
    expect(head.querySelector('.ch-helm-glyph')).not.toBeNull();
    expect(head.querySelector('.ch-teamswitch__chev')).toBeNull();
    expect(head.textContent).toBe('VarsityDemo University Golf');
    expect(screen.queryByRole('button', { name: /Switch team/ })).toBeNull();
  });

  it('missing data: no school line without a school, and today’s brand without a team name', () => {
    const { container, unmount } = mount({ teamSwitch: two });
    expect(container.querySelector('.ch-teamswitch small')).toBeNull();
    unmount();
    const noTeam = mount({ user: { ...coach, teamName: undefined } as GolfUserData });
    expect(noTeam.container.querySelector('.ch-brand--team')).toBeNull();
    expect(noTeam.container.querySelector('.ch-brand .ch-brand__line')).not.toBeNull();
  });

  it('the Glyph is decorative beside the words, so the switch is named by the team', () => {
    const { container } = mount({ teamSwitch: two });
    expect(container.querySelector('.ch-helm-glyph')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('the Glyph draws its dimples as holes in one path: no mask ids to collide, no colour written in', () => {
    const { container } = mount({ teamSwitch: two });
    const glyph = container.querySelector('.ch-helm-glyph')!;
    expect(glyph.querySelector('mask')).toBeNull();
    const ball = glyph.querySelector('path')!;
    expect(ball.getAttribute('fill-rule')).toBe('evenodd');
    expect(ball.getAttribute('fill')).toBe('currentColor');
    // The ball and its five dimples: six circles in one path.
    expect(ball.getAttribute('d')!.match(/M/g)).toHaveLength(6);
  });

  it('every rule in top-bar.css is scoped to markup only the top bar package draws', () => {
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

describe('the page’s name and the search field (every-page-16)', () => {
  const css = readFileSync(join(__dirname, '../../styles/top-bar.css'), 'utf8');
  const rule = (selector: string) => css.slice(css.indexOf(`\n  ${selector} {`)).split('}')[0]!;

  it('the field holds a place in the row, so a long name can’t run under it', () => {
    expect(rule('.ch-topbar__find')).not.toMatch(/position: absolute/);
    expect(rule('.ch-topbar__find')).toMatch(/flex: 0 1 min\(44%, 560px\);/);
    expect(rule('.ch-topbar__lead ~ .ch-topbar__crumbs')).toMatch(/flex: 1 1 0;/);
    expect(rule('.ch-topbar__find ~ .ch-topbar__actions')).toMatch(/flex: 1 1 /);
  });

  it('a name too long for its place ends in an ellipsis, and the section before it gives way first', () => {
    expect(rule('.ch-topbar__lead ~ .ch-topbar__crumbs > .ch-topbar__crumb > :not(svg)')).toMatch(/text-overflow: ellipsis;/);
    expect(rule('.ch-topbar__lead ~ .ch-topbar__crumbs > .ch-topbar__crumb')).toMatch(/flex: 0 3 auto;/);
    expect(rule('.ch-topbar__lead ~ .ch-topbar__crumbs > .ch-topbar__crumb:last-child')).toMatch(/flex-shrink: 1;/);
  });

  it('a trail that names the team keeps its own width, and the search field gives way on one line', () => {
    expect(rule('.ch-topbar__lead ~ .ch-topbar__crumbs:has(> .is-team)')).toMatch(/min-width: max-content;/);
    expect(rule('.ch-topbar__lead ~ .ch-topbar__crumbs > .is-team > :not(svg)')).toMatch(/max-width: min\(44ch, 30vw\);/);
    expect(rule('.ch-topbar__find .ch-topbar__search-t')).toMatch(/white-space: nowrap;/);
  });

  it('on a narrow desk the field gives way, then the team’s name, and no key is pushed off the bar', () => {
    const narrow = css.slice(css.indexOf('@media (max-width: 1199px) {'));
    const inNarrow = (selector: string) => narrow.slice(narrow.indexOf(`\n    ${selector} {`)).split('}')[0]!;
    expect(inNarrow('.ch-topbar__lead ~ .ch-topbar__crumbs:has(> .is-team)')).toMatch(/flex-basis: auto;\s*min-width: 0;/);
    expect(inNarrow('.ch-topbar__crumbs:has(> .is-team) ~ .ch-topbar__find')).toMatch(/flex-shrink: 9999;/);
    expect(inNarrow('.ch-topbar__lead ~ .ch-topbar__crumbs > .ch-topbar__crumb.is-team')).toMatch(/flex-shrink: 999;/);
  });

  it('the sidebar’s team and school wrap, never cut', () => {
    for (const selector of ['.ch-teamswitch__name b {', '.ch-teamswitch__name small {']) {
      const block = css.slice(css.indexOf(`\n${selector}`)).split('}')[0]!;
      expect(block).toMatch(/overflow-wrap: anywhere;/);
      expect(block).not.toMatch(/nowrap|ellipsis/);
    }
    expect(css.slice(css.indexOf('\n.ch-teamswitch {')).split('}')[0]).toMatch(/min-height: /);
  });
});

describe('the search field beside CoachHelm’s switch', () => {
  const css = readFileSync(join(__dirname, '../../styles/top-bar.css'), 'utf8');
  const beside = (rule: string) => css.slice(css.indexOf('/* CoachHelm’s views put'.replace('’', "'"))).includes(rule);

  it('stands in the row after the switch, and never on top of it: it gives up its width, and the switch gives up none until then', () => {
    expect(css).toMatch(/\.ch-topbar__find:has\(~ \.ch-topbar__dslot > \.ch-hsw\) \{\s*position: static;\s*order: 1;[^}]*flex: 0 9999 min\(44%, 560px\);\s*min-width: 36px;/);
    expect(beside('.ch-topbar__find ~ .ch-topbar__dslot:has(> .ch-hsw) ~ .ch-topbar__actions {\n    flex: none;\n    order: 2;')).toBe(true);
  });

  it('is centred again only on a coach’s page, and only where that clears Team and Ask', () => {
    expect(css.match(/\.ch-hsw\[data-ch-switch='(\w+)'\]\) \{\s*position: absolute;/g)).toHaveLength(1);
    expect(css).toMatch(/@container \(min-width: 960px\) \{\s*\.ch-topbar__find:has\(~ \.ch-topbar__dslot > \.ch-hsw\[data-ch-switch='coach'\]\) \{\s*position: absolute;/);
  });

  it('gives up its key hint, then its words, never its icon, and is still called Search', () => {
    const at = (w: number) => css.slice(css.indexOf(`@container ch-find (max-width: ${w}px)`)).split('\n  }\n')[0]!;
    expect(at(180)).toMatch(/\.ch-cmd-keys \{\s*display: none;/);
    // Out of sight, not out of the page: a key with no words left on it would have no name.
    expect(at(96)).toMatch(/\.ch-topbar__search-t \{[^}]*clip-path: inset\(50%\);/);
    expect(at(96)).not.toMatch(/\.ch-topbar__search-t \{[^}]*display: none/);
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
