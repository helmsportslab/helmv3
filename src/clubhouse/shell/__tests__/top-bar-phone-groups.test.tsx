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
import { FLAG_REGISTRY } from '@/lib/flags';
import { MenuButton } from '../MenuButton';
import { SectionMenu } from '../SectionMenu';
import { SectionMenuProvider } from '../section-menu-state';
import { SectionSwitchProvider } from '../section-switch';
import { TopBar } from '../TopBar';
import { previewTopBarFlags } from '../top-bar-flags';

const COACH = 'coach' as const;
afterEach(cleanup);

function mountBar(groups: boolean) {
  return render(
    <LazyMotion features={domAnimation}>
      <SectionSwitchProvider pathname="/golf/dashboard" role={COACH} shell={PREVIEW_SHELL}>
        <SectionMenuProvider pathname="/golf/dashboard" role={COACH} shell={PREVIEW_SHELL}>
          <div className="ch-root" data-ui="clubhouse">
            <TopBar item={undefined} pathname="/golf/dashboard" teamName="Varsity" groups={groups} />
            <SectionMenu />
          </div>
        </SectionMenuProvider>
      </SectionSwitchProvider>
    </LazyMotion>,
  );
}

describe('Top bar part B: iPhone Two groups (flag clubhouse_topbar_phone_groups)', () => {
  it('ships off: the flag is registered off in every environment', () => {
    const flag = FLAG_REGISTRY.find((f) => f.feature_id === 'clubhouse_topbar_phone_groups');
    expect(flag?.default).toBe(false);
    expect(flag?.environment).toEqual({ production: false, preview: false, development: false });
  });

  it('flag off: today’s bar, the GolfHelm disc and separate keys, no groups', () => {
    const { container } = mountBar(false);
    expect(container.querySelector('.ch-topbar__team')).not.toBeNull();
    expect(container.querySelector('.ch-topbar__group')).toBeNull();
    expect(container.querySelector('.ch-helm-glyph')).toBeNull();
  });

  it('flag on: the menu and the brass Glyph are one button on the left; the bell sits in the trail group', () => {
    const { container } = mountBar(true);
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
    const { container } = mountBar(true);
    const lead = container.querySelector<HTMLButtonElement>('.ch-topbar__group--lead')!;
    expect(lead.getAttribute('aria-expanded')).toBe('false');
    act(() => void fireEvent.click(lead.querySelector('.ch-topbar__glyph')!));
    expect(lead.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('button', { name: 'Close menu' })).toBe(lead);
  });

  it('the menu button alone is unchanged without the flag', () => {
    render(
      <SectionMenuProvider pathname="/golf/dashboard" role={COACH} shell={PREVIEW_SHELL}>
        <MenuButton />
      </SectionMenuProvider>,
    );
    const b = screen.getByRole('button', { name: /^Menu/ });
    expect(b.className).toBe('ch-menubtn');
    expect(b.querySelector('.ch-menubtn__slice')).toBeNull();
  });

  it('the preview override turns part B on only when asked', () => {
    expect(previewTopBarFlags('phone')).toMatchObject({ teamSwitcher: false, phoneGroups: true });
    expect(previewTopBarFlags('team')).toMatchObject({ teamSwitcher: true, phoneGroups: false });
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
