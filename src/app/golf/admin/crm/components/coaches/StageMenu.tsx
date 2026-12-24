'use client';

import { IconChevronDown } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { STATUS_COLORS, STATUS_CONFIG, type CoachStatus } from '../../crm-config';
import { StatusWord } from './StatusWord';

export const ALL_STAGES = (Object.keys(STATUS_CONFIG) as CoachStatus[]).sort((a, b) => STATUS_CONFIG[a].order - STATUS_CONFIG[b].order);

export function StageWord({ stage, className }: { stage: CoachStatus; className?: string }) {
  return <StatusWord dot={STATUS_COLORS[stage]?.dot ?? 'bg-text-tertiary'} className={className}>{STATUS_CONFIG[stage]?.label ?? stage}</StatusWord>;
}

/** Where a coach is in the pipeline, and the menu that moves them. */
export function StageMenu({ stage, who, onChange, className }: {
  stage: CoachStatus;
  who: string;
  onChange: (stage: CoachStatus) => void;
  className?: string;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          aria-label={`Stage for ${who}: ${STATUS_CONFIG[stage]?.label ?? stage}`}
          className={cn('min-h-11 max-w-full justify-start gap-1.5 rounded-fw-sm px-2 py-0 font-normal hover:bg-surface-tint lg:min-h-8', className)}
        >
          <StageWord stage={stage} />
          <IconChevronDown size={14} aria-hidden className="shrink-0 text-text-tertiary" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="crm-menu">
        {ALL_STAGES.map((s) => (
          <DropdownMenuItem key={s} selected={s === stage} onSelect={() => { if (s !== stage) onChange(s); }}>
            <StageWord stage={s} />
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
