'use client';

import { useState, type ReactNode } from 'react';
import { IconChevronDown, IconX } from '@/components/icons';
import { Button, IconButton } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { PRIORITY_CONFIG } from '../crm-config';
import { CRM_DANGER_ACTION_CLASS, CRM_ICON_ACTION_CLASS, CRM_PRIMARY_ACTION_CLASS, CRM_SECONDARY_ACTION_CLASS } from '../page-contracts';
import { ALL_STAGES, StageWord } from './coaches/StageMenu';

interface BulkActionsBarProps {
  selectedCount: number;
  onAction: (action: string, value?: unknown) => void;
  onClear: () => void;
  /** The Gmail template picker: which email the rows' Gmail buttons write. */
  children?: ReactNode;
}

/** What to do with the ticked coaches. It floats over the list, so it is there wherever the ticking stopped. */
export function BulkActionsBar({ selectedCount, onAction, onClear, children }: BulkActionsBarProps) {
  const [confirming, setConfirming] = useState(false);
  return (
    <div role="region" aria-label="Selected coaches" className="crm-selected animate-slide-up">
      <span className="px-1 text-sm font-semibold tabular-nums text-text-primary">{selectedCount.toLocaleString()} selected</span>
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
              <Button variant="ghost" className={cn(CRM_SECONDARY_ACTION_CLASS, 'gap-1.5 px-3')}>Move to <IconChevronDown size={14} aria-hidden /></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent side="top" align="start" className="crm-menu">
              {ALL_STAGES.map((stage) => <DropdownMenuItem key={stage} onSelect={() => onAction('status', stage)}><StageWord stage={stage} /></DropdownMenuItem>)}
            </DropdownMenuContent>
          </DropdownMenu>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" className={cn(CRM_SECONDARY_ACTION_CLASS, 'gap-1.5 px-3')}>More <IconChevronDown size={14} aria-hidden /></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent side="top" align="start" className="crm-menu">
              <DropdownMenuItem onSelect={() => onAction('star')}>Star</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => onAction('unstar')}>Remove star</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuLabel>Priority</DropdownMenuLabel>
              {[0, 1, 2].map((p) => <DropdownMenuItem key={p} onSelect={() => onAction('priority', p)}>{PRIORITY_CONFIG[p]!.label}</DropdownMenuItem>)}
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => setConfirming(true)} className="text-fw-danger-ink">Archive</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          {children && <div className="max-lg:hidden">{children}</div>}
        </>
      )}
      <IconButton variant="default" onClick={onClear} aria-label="Clear selection" className={cn(CRM_ICON_ACTION_CLASS, 'max-lg:ml-auto')}>
        <IconX size={16} aria-hidden />
      </IconButton>
    </div>
  );
}
