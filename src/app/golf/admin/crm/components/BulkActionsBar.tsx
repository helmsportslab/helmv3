'use client';

import { useState } from 'react';
import { IconChevronDown, IconMoreHorizontal, IconX } from '@/components/icons';
import { Button, IconButton } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { PRIORITY_CONFIG } from '../crm-config';
import { CRM_DANGER_ACTION_CLASS, CRM_ICON_ACTION_CLASS, CRM_PRIMARY_ACTION_CLASS, CRM_SECONDARY_ACTION_CLASS } from '../page-contracts';
import { ALL_STAGES, StageWord } from './coaches/StageMenu';
import type { ManualGmailTemplate } from './GmailTemplatePicker';

interface BulkActionsBarProps {
  selectedCount: number;
  onAction: (action: string, value?: unknown) => void;
  onClear: () => void;
  /** Which email the rows' Gmail buttons write; null is an empty one. */
  templates: readonly ManualGmailTemplate[];
  template: ManualGmailTemplate | null;
  onTemplate: (template: ManualGmailTemplate | null) => void;
}

/** What to do with the ticked coaches. It floats over the list, so it is there wherever the ticking stopped. */
export function BulkActionsBar({ selectedCount, onAction, onClear, templates, template, onTemplate }: BulkActionsBarProps) {
  const [confirming, setConfirming] = useState(false);
  return (
    <div role="region" aria-label="Selected coaches" className="crm-selected animate-slide-up">
      <IconButton variant="default" onClick={onClear} aria-label="Clear selection" className={cn(CRM_ICON_ACTION_CLASS, 'bg-transparent')}>
        <IconX size={16} aria-hidden />
      </IconButton>
      <span className="mr-auto whitespace-nowrap pr-1 text-sm font-semibold tabular-nums text-text-primary">{selectedCount.toLocaleString()} selected</span>
      {confirming ? (
        <>
          <span className="text-sm text-text-secondary">Archive them? They can be brought back.</span>
          <Button variant="ghost" onClick={() => { onAction('delete'); setConfirming(false); }} className={CRM_DANGER_ACTION_CLASS}>Archive</Button>
          <Button variant="ghost" onClick={() => setConfirming(false)} className={CRM_SECONDARY_ACTION_CLASS}>Keep</Button>
        </>
      ) : (
        <>
          <Button onClick={() => onAction('email')} className={CRM_PRIMARY_ACTION_CLASS}>Email</Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" className={cn(CRM_SECONDARY_ACTION_CLASS, 'gap-1.5 px-3')}>Move to <IconChevronDown size={14} aria-hidden className="max-lg:hidden" /></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent side="top" align="start" className="crm-menu">
              {ALL_STAGES.map((stage) => <DropdownMenuItem key={stage} onSelect={() => onAction('status', stage)}><StageWord stage={stage} /></DropdownMenuItem>)}
            </DropdownMenuContent>
          </DropdownMenu>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" className={cn(CRM_SECONDARY_ACTION_CLASS, 'gap-1.5 px-3 max-lg:w-11 max-lg:px-0')}>
                <span className="max-lg:sr-only">More</span>
                <IconChevronDown size={14} aria-hidden className="max-lg:hidden" />
                <IconMoreHorizontal size={18} aria-hidden className="lg:hidden" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent side="top" align="start" className="crm-menu">
              <DropdownMenuItem onSelect={() => onAction('star')}>Star</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => onAction('unstar')}>Remove star</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuLabel>Priority</DropdownMenuLabel>
              {[0, 1, 2].map((p) => <DropdownMenuItem key={p} onSelect={() => onAction('priority', p)}>{PRIORITY_CONFIG[p]!.label}</DropdownMenuItem>)}
              <DropdownMenuSeparator />
              {templates.length > 0 && (
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger>Gmail template</DropdownMenuSubTrigger>
                  <DropdownMenuSubContent className="crm-menu max-h-80 overflow-y-auto">
                    {[null, ...templates].map((t) => (
                      <DropdownMenuItem key={t?.id ?? 'none'} selected={(template?.id ?? null) === (t?.id ?? null)} onSelect={() => onTemplate(t)}>{t?.name ?? 'None, a blank email'}</DropdownMenuItem>
                    ))}
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
              )}
              <DropdownMenuItem onSelect={() => setConfirming(true)} className="text-fw-danger-ink">Archive</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </>
      )}
    </div>
  );
}
