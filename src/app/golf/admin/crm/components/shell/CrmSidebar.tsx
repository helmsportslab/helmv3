'use client';

import type { ReactNode } from 'react';
import { IconArrowLeft } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { TABS, type TabId } from '../../page-contracts';

const GROUPS = [
  { id: 'work', label: null },
  { id: 'email', label: 'Email' },
] as const;

interface CrmSidebarProps {
  active: TabId;
  onSelect: (id: TabId) => void;
  /** How many things are waiting in a destination; 0 shows nothing. */
  badge: (id: TabId) => number;
  collapsed: boolean;
  /** The saved lists, drawn under the destinations. */
  children?: ReactNode;
}

/** The brass ball-wheel, Clubhouse's mark (src/clubhouse/ui/HelmGlyph.tsx, which code outside Clubhouse may not import). */
function HelmWheel() {
  return (
    <svg width={30} height={30} viewBox="0 0 300 300" aria-hidden focusable="false" className="crm-wheel">
      <g fill="none" stroke="currentColor">
        <circle cx="150" cy="150" r="94" strokeWidth="26" />
        {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
          <line key={deg} x1="150" y1="46" x2="150" y2="17" strokeWidth="30" strokeLinecap="round" transform={`rotate(${deg} 150 150)`} />
        ))}
      </g>
      <circle cx="150" cy="150" r="58" fill="currentColor" />
    </svg>
  );
}

/** The desktop sidebar: the destinations in ivory on the green frame, as Clubhouse's. */
export function CrmSidebar({ active, onSelect, badge, collapsed, children }: CrmSidebarProps) {
  const row = (tab: (typeof TABS)[number]) => {
    const count = badge(tab.id);
    return (
      <Button
        key={tab.id}
        variant="ghost"
        onClick={() => onSelect(tab.id)}
        aria-label={count > 0 ? `${tab.label}, ${count} waiting` : tab.label}
        aria-current={active === tab.id ? 'page' : undefined}
        title={collapsed ? tab.label : `${tab.label} (${tab.shortcut})`}
        className={cn('crm-nav', collapsed && 'crm-nav--icon')}
      >
        <tab.Icon size={16} aria-hidden />
        {!collapsed && <span>{tab.label}</span>}
        {count > 0 && <span className="crm-nav__n" aria-hidden>{count > 99 ? '99+' : count}</span>}
      </Button>
    );
  };

  return (
    <aside
      className={cn('crm-side fixed inset-y-0 left-0 z-50 hidden flex-col overflow-y-auto lg:flex', collapsed ? 'w-[64px]' : 'w-[232px]')}
    >
      <div className={cn('crm-brand', collapsed && 'crm-nav--icon')}>
        <HelmWheel />
        <span className={cn('min-w-0', collapsed && 'sr-only')}>
          <span className="block text-[15px] font-semibold leading-5">CRM</span>
          <span className="block text-xs leading-4 text-nav-text-dim">GolfHelm coaches</span>
        </span>
      </div>

      <nav aria-label="CRM" className="flex flex-col">
        {GROUPS.map((group) => (
          <div key={group.id} className="flex flex-col gap-0.5">
            {group.label && !collapsed && <p className="crm-nav__head">{group.label}</p>}
            {group.label && collapsed && <span className="mx-2 my-2 h-px bg-nav-text/20" aria-hidden />}
            {TABS.filter((t) => t.section === group.id).map(row)}
          </div>
        ))}
      </nav>

      {!collapsed && children}

      <div className="mt-auto border-t border-nav-text/20 pt-2">
        {TABS.filter((t) => t.section === 'admin').map(row)}
        {/* The admin dashboard, not /golf/admin: that console is retired and redirects here. */}
        <a href="/admin" title={collapsed ? 'Helm Bridge' : undefined} aria-label="Back to Helm Bridge" className={cn('crm-nav', collapsed && 'crm-nav--icon')}>
          <IconArrowLeft size={16} aria-hidden />
          {!collapsed && <span>Helm Bridge</span>}
        </a>
      </div>
    </aside>
  );
}
