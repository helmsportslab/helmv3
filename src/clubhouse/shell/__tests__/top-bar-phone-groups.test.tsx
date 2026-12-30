import { LazyMotion, domAnimation } from 'motion/react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), prefetch: vi.fn(), refresh: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => '/golf/dashboard' }));
vi.mock('@/contexts/notification-badge-context', () => ({ useNotificationBadges: () => ({ notificationsUnread: 0, calendarNotifications: 0, refetch: vi.fn() }) }));
vi.mock('../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('../use-prefetch-tabs', () => ({ usePrefetchTabs: () => undefined, useIdleRowsAhead: () => undefined }));
vi.mock('@/hooks/golf/use-appearance-preferences', () => ({ useAppearancePreferences: () => ({ showAnimations: false, updatePreferences: vi.fn() }) }));

import { PREVIEW_SHELL } from '../../preview/fixtures';
import { MenuButton } from '../MenuButton';
import { SectionMenu } from '../SectionMenu';
import { SectionMenuProvider } from '../section-menu-state';
import { SectionSwitchProvider } from '../section-switch';
import { TopBar } from '../TopBar';

const COACH = 'coach' as const;
afterEach(cleanup);

function mountBar() {
  return render(
    <LazyMotion features={domAnimation}>
      <SectionSwitchProvider pathname="/golf/dashboard" role={COACH} shell={PREVIEW_SHELL}>
        <SectionMenuProvider pathname="/golf/dashboard" role={COACH} shell={PREVIEW_SHELL}>
          <div className="ch-root" data-ui="clubhouse">
            <TopBar item={undefined} pathname="/golf/dashboard" teamName="Varsity" />
            <SectionMenu />
          </div>
        </SectionMenuProvider>
      </SectionSwitchProvider>
    </LazyMotion>,
  );
}

describe('Top bar part B: iPhone Two groups', () => {
  it('the menu and the brass Glyph are one button on the left; the bell sits in the trail group', () => {
    const { container } = mountBar();
    expect(container.querySelector('.ch-topbar__team')).toBeNull();
    const lead = container.querySelector('.ch-topbar__group--lead')!;
    expect(lead.tagName).toBe('BUTTON');
    expect(lead.querySelector('.ch-helm-glyph')).not.toBeNull();
    // One target, named once: the Glyph is decorative inside the menu button.
    expect(lead.querySelector('.ch-topbar__glyph')?.getAttribute('aria-hidden')).toBe('true');
    expect(lead.getAttribute('aria-label')).toMatch(/^Menu/);
    const trail = container.querySelector('.ch-topbar__group--trail')!;
    expect(trail.querySelector('.ch-bell')).not.toBeNull();
    // The settings gear and the search key stay outside the group (desktop only; hidden on the phone).
    expect(trail.querySelector('.ch-topbar__settings')).toBeNull();
  });

  it('the Glyph opens the section menu too, and the button says so', () => {
    const { container } = mountBar();
    const lead = container.querySelector<HTMLButtonElement>('.ch-topbar__group--lead')!;
    expect(lead.getAttribute('aria-expanded')).toBe('false');
    act(() => void fireEvent.click(lead.querySelector('.ch-topbar__glyph')!));
    expect(lead.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('button', { name: 'Close menu' })).toBe(lead);
  });

  it('the menu button is always the lead group: the lines and the Glyph, one button with one name', () => {
    render(
      <SectionMenuProvider pathname="/golf/dashboard" role={COACH} shell={PREVIEW_SHELL}>
        <MenuButton />
      </SectionMenuProvider>,
    );
    const b = screen.getByRole('button', { name: /^Menu/ });
    expect(b.className).toBe('ch-menubtn ch-topbar__group ch-topbar__group--lead');
    expect(b.querySelectorAll('.ch-menubtn__slice')).toHaveLength(2);
    expect(b.querySelector('.ch-topbar__glyph svg')).not.toBeNull();
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });

  it('hit areas: every slice of each capsule is at least 44 x 44', () => {
    const css = readFileSync(join(__dirname, '../../styles/top-bar.css'), 'utf8');
    expect(css).toMatch(/\.ch-topbar__group \{[^}]*height: 44px;/);
    expect(css).toMatch(/\.ch-topbar__group > \*,[^{]*\{[^}]*min-width: 44px;[^}]*height: 44px;/);
    expect(css).toMatch(/\.ch-menubtn__slice \{[^}]*width: 44px;[^}]*height: 44px;/);
  });

  it('flat: the capsule is a fill and a hairline, no gradient, sheen or blur', () => {
    const css = readFileSync(join(__dirname, '../../styles/top-bar.css'), 'utf8');
    const part = css.slice(css.indexOf('Part B'));
    expect(part).not.toMatch(/gradient|backdrop-filter|blur\(/);
  });
});

describe('the desk’s trail on a Team page', () => {
  function crumbsFor(teamName: string | null) {
    const item = { id: 'hub', section: 'Team', label: 'Team Hub' } as unknown as Parameters<typeof TopBar>[0]['item'];
    const { container } = render(
      <LazyMotion features={domAnimation}>
        <SectionSwitchProvider pathname="/golf/dashboard/team-hub" role={COACH} shell={PREVIEW_SHELL}>
          <SectionMenuProvider pathname="/golf/dashboard/team-hub" role={COACH} shell={PREVIEW_SHELL}>
            <TopBar item={item} pathname="/golf/dashboard/team-hub" teamName={teamName} rail={{ folded: false, onFold: vi.fn() }} />
          </SectionMenuProvider>
        </SectionSwitchProvider>
      </LazyMotion>,
    );
    return Array.from(container.querySelectorAll('.ch-topbar__crumb'));
  }

  it('marks the crumb that names the team, which the bar keeps at its full width', () => {
    const [team, page] = crumbsFor('Varsity');
    expect(team!.textContent).toBe('Varsity');
    expect(team!.classList.contains('is-team')).toBe(true);
    expect(page!.classList.contains('is-team')).toBe(false);
  });

  it('marks nothing without a team name', () => {
    expect(crumbsFor(null).some((c) => c.classList.contains('is-team'))).toBe(false);
  });
});
