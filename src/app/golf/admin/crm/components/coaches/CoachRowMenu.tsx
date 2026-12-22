'use client';

import { IconMoreHorizontal } from '@/components/icons';
import { IconButton } from '@/components/ui/button';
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
import { CRM_ASSIGNEES, PRIORITY_CONFIG, type Coach, type CoachStatus, type CrmAssignee } from '../../crm-config';
import { CRM_ICON_ACTION_CLASS } from '../../page-contracts';
import { ALL_STAGES, StageWord } from './StageMenu';

export interface CoachRowActions {
  onLogContact: (coach: Coach) => void;
  onStatusChange: (coachId: string, status: CoachStatus) => void;
  onToggleStar: (coachId: string, currentStarred: boolean) => void;
  onPriorityChange: (coachId: string, priority: number) => void;
  onSetAssignee: (coachId: string, assignee: CrmAssignee | null) => void;
  onSchoolClick?: (school: string) => void;
  /** Opens Gmail to them, or sends when `gmailDirectSend` is on. Left out when no template is picked. */
  onOpenInGmail?: (coach: Coach) => void;
  gmailDirectSend?: boolean;
}

/** Everything one coach's row can do. The same menu in the table, by school and by conference. */
export function CoachRowMenu({ coach, actions }: { coach: Coach; actions: CoachRowActions }) {
  const { onOpenInGmail, onSchoolClick } = actions;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton variant="default" aria-label={`More for ${coach.name}`} className={CRM_ICON_ACTION_CLASS}>
          <IconMoreHorizontal size={18} aria-hidden />
        </IconButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="crm-menu w-60">
        {(coach.email || coach.phone) && (
          <DropdownMenuLabel className="space-y-0.5 font-normal">
            {coach.email && <span className="block truncate">{coach.email}</span>}
            {coach.phone && <span className="block truncate">{coach.phone}</span>}
          </DropdownMenuLabel>
        )}
        <DropdownMenuItem onSelect={() => actions.onLogContact(coach)}>Log a contact</DropdownMenuItem>
        {coach.email && onOpenInGmail && (
          <DropdownMenuItem onSelect={() => onOpenInGmail(coach)}>{actions.gmailDirectSend ? 'Send via Gmail' : 'Open in Gmail'}</DropdownMenuItem>
        )}
        {coach.email && <DropdownMenuItem asChild><a href={`mailto:${coach.email}`}>Email</a></DropdownMenuItem>}
        {coach.phone && <DropdownMenuItem asChild><a href={`tel:${coach.phone}`}>Call</a></DropdownMenuItem>}
        {onSchoolClick && coach.school && <DropdownMenuItem onSelect={() => onSchoolClick(coach.school)}>Everyone at this school</DropdownMenuItem>}
        <DropdownMenuSeparator />
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>Stage</DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="crm-menu">
            {ALL_STAGES.map((s) => (
              <DropdownMenuItem key={s} selected={s === coach.status} onSelect={() => actions.onStatusChange(coach.id, s)}><StageWord stage={s} /></DropdownMenuItem>
            ))}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>Priority</DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="crm-menu">
            {[0, 1, 2].map((p) => (
              <DropdownMenuItem key={p} selected={p === coach.priority} onSelect={() => actions.onPriorityChange(coach.id, p)}>{PRIORITY_CONFIG[p]!.label}</DropdownMenuItem>
            ))}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>Owner</DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="crm-menu">
            {[...CRM_ASSIGNEES, null].map((who) => (
              <DropdownMenuItem key={who ?? 'none'} selected={(coach.assigned_to ?? null) === who} onSelect={() => actions.onSetAssignee(coach.id, who)}>{who ?? 'Nobody'}</DropdownMenuItem>
            ))}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuItem onSelect={() => actions.onToggleStar(coach.id, coach.is_starred)}>{coach.is_starred ? 'Remove star' : 'Star'}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
