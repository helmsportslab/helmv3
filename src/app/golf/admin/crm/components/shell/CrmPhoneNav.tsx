'use client';

import { useState } from 'react';
import { IconArrowLeft, IconChevronRight, IconDownload, IconMoreHorizontal, IconUpload, IconX } from '@/components/icons';
import { Button, IconButton } from '@/components/ui/button';
import { useFocusTrap } from '@/hooks/use-focus-trap';
import { MOBILE_BAR_TABS, MOBILE_MORE_TABS, TABS, type TabId } from '../../page-contracts';

interface CrmPhoneNavProps {
  active: TabId;
  onSelect: (id: TabId) => void;
  badge: (id: TabId) => number;
  onImport: () => void;
  onExport: () => void;
  /** So the page can hold its keyboard shortcuts while the sheet is open. */
  onSheetChange?: (open: boolean) => void;
}

const tabOf = (id: TabId) => TABS.find((t) => t.id === id)!;

/** The phone's tab bar, and the sheet behind More. */
export function CrmPhoneNav({ active, onSelect, badge, onImport, onExport, onSheetChange }: CrmPhoneNavProps) {
  const [open, setOpenState] = useState(false);
  const setOpen = (next: boolean) => {
    setOpenState(next);
    onSheetChange?.(next);
  };
  const { modalRef } = useFocusTrap(open, () => setOpen(false));
  const inMore = (MOBILE_MORE_TABS as readonly string[]).includes(active);
  const pick = (run: () => void) => () => {
    setOpen(false);
    run();
  };

  return (
    <>
      <nav aria-label="CRM" className="crm-tabbar fixed inset-x-0 bottom-0 z-40 pb-safe lg:hidden">
        <div className="flex h-[58px] items-stretch px-1">
          {MOBILE_BAR_TABS.map((id) => {
            const tab = tabOf(id);
            const count = badge(id);
            return (
              <Button key={id} variant="ghost" onClick={() => onSelect(id)} aria-current={active === id ? 'page' : undefined} className="crm-tab">
                <span className="relative">
                  <tab.Icon size={22} aria-hidden />
                  {count > 0 && (
                    <span className="crm-tab__n">
                      {count > 99 ? '99+' : count}
                      <span className="sr-only"> waiting</span>
                    </span>
                  )}
                </span>
                <span>{tab.label}</span>
              </Button>
            );
          })}
          <Button
            variant="ghost"
            onClick={() => setOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={open}
            data-on={inMore || undefined}
            className="crm-tab"
          >
            <IconMoreHorizontal size={22} aria-hidden />
            <span>More</span>
          </Button>
        </div>
      </nav>

      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          {/* The scrim closes the sheet by touch; the keyboard has Escape and the Close button. */}
          <div className="absolute inset-0 bg-[rgb(28_25_18/0.32)]" onClick={() => setOpen(false)} aria-hidden />
          <div
            ref={modalRef}
            role="dialog"
            aria-modal="true"
            aria-label="More"
            className="absolute inset-x-0 bottom-0 rounded-t-fw-lg bg-canvas pb-safe shadow-raise animate-in slide-in-from-bottom-4 duration-200"
          >
            <div className="flex items-center justify-between py-2 pl-4 pr-2">
              <h2 className="crm-card__title">More</h2>
              <IconButton variant="default" aria-label="Close" onClick={() => setOpen(false)} className="h-11 w-11 bg-transparent text-text-secondary">
                <IconX size={20} aria-hidden />
              </IconButton>
            </div>
            <div className="space-y-3 px-4 pb-4">
              <div className="crm-rows overflow-hidden rounded-card border border-border-subtle bg-surface">
                {MOBILE_MORE_TABS.map((id) => {
                  const tab = tabOf(id);
                  return (
                    <Button key={id} variant="ghost" onClick={pick(() => onSelect(id))} aria-current={active === id ? 'page' : undefined} className="crm-row">
                      <tab.Icon size={20} className="text-text-secondary" aria-hidden />
                      <span className="flex-1">{tab.label}</span>
                      <IconChevronRight size={16} className="text-text-tertiary" aria-hidden />
                    </Button>
                  );
                })}
              </div>
              <div className="crm-rows overflow-hidden rounded-card border border-border-subtle bg-surface">
                <Button variant="ghost" onClick={pick(onImport)} className="crm-row">
                  <IconUpload size={20} className="text-text-secondary" aria-hidden /> Import coaches
                </Button>
                <Button variant="ghost" onClick={pick(onExport)} className="crm-row">
                  <IconDownload size={20} className="text-text-secondary" aria-hidden /> Export coaches
                </Button>
              </div>
              <div className="overflow-hidden rounded-card border border-border-subtle bg-surface">
                <a href="/admin" className="crm-row">
                  <IconArrowLeft size={20} className="text-text-secondary" aria-hidden /> Back to Helm Bridge
                </a>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
