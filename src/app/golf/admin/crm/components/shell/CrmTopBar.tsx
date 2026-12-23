'use client';

import { IconArrowLeft, IconPlus, IconSearch } from '@/components/icons';
import { IconButton, Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/** The desktop's top line: fold the sidebar away, and one search for coaches, schools and commands. */
export function CrmTopBar({
  collapsed,
  onToggleSidebar,
  onSearch,
}: {
  collapsed: boolean;
  onToggleSidebar: () => void;
  onSearch: () => void;
}) {
  return (
    <div className="hidden h-14 shrink-0 items-center gap-3 px-10 lg:flex">
      <IconButton
        variant="default"
        onClick={onToggleSidebar}
        aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        aria-expanded={!collapsed}
        className="-ml-2 h-9 w-9 rounded-fw-md bg-transparent text-text-secondary hover:bg-surface-tint"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
          <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
          <path d="M9.5 4.5v15" />
        </svg>
      </IconButton>
      <Button variant="ghost" onClick={onSearch} className="crm-search mx-auto w-full max-w-[520px]">
        <IconSearch size={16} aria-hidden />
        <span className="flex-1 text-left">Search coaches, schools and pages</span>
        <kbd aria-hidden className="font-sans text-xs text-text-tertiary">⌘K</kbd>
      </Button>
      <span className="w-7" aria-hidden />
    </div>
  );
}

/** The phone's green bar, as Clubhouse's: the page's name, or the open item's with the arrow that closes it; search and add. */
export function CrmPhoneTopBar({ title, onBack, onSearch, onAdd }: { title: string; onBack?: () => void; onSearch: () => void; onAdd: () => void }) {
  const key = 'h-11 w-11 min-w-11 shrink-0 rounded-fw-md bg-transparent text-nav-text hover:bg-nav-surface';
  return (
    <header className="crm-topbar fixed inset-x-0 top-0 z-40 pt-[env(safe-area-inset-top)] lg:hidden">
      <div className="flex h-[52px] items-center px-1">
        {onBack && (
          <IconButton variant="default" aria-label="Back" onClick={onBack} className={key}>
            <IconArrowLeft size={20} aria-hidden />
          </IconButton>
        )}
        <p className={cn('min-w-0 flex-1 truncate crm-bar__title', !onBack && 'pl-3')}>{title}</p>
        <IconButton variant="default" aria-label="Search" onClick={onSearch} className={key}>
          <IconSearch size={20} aria-hidden />
        </IconButton>
        <IconButton variant="default" aria-label="Add coach" onClick={onAdd} className={key}>
          <IconPlus size={22} aria-hidden />
        </IconButton>
      </div>
    </header>
  );
}
