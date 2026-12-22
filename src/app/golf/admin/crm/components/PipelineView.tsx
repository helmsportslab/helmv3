'use client';

import { useEffect, useMemo, useState } from 'react';
import { IconArrowRight, IconStar } from '@/components/icons';
import { SkeletonList } from '@/components/fairway';
import { Button, IconButton } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { getStageAges, type StageAge } from '@/app/golf/actions/crm-stage-ages';
import { signsOf, type CoachSigns, type SignsByCoach } from '@/lib/crm/coach-signs';
import { cn } from '@/lib/utils';
import { PRIORITY_CONFIG, STATUS_CONFIG, type Coach, type CoachStatus, type PipelineStage } from '../crm-config';
import { CRM_PRIMARY_ACTION_CLASS, CRM_SECONDARY_ACTION_CLASS, CRM_TERTIARY_ACTION_CLASS } from '../page-contracts';
import { daysAgo, divisionWords } from './coaches/coach-words';
import { StageMenu, StageWord } from './coaches/StageMenu';
import { agingTier, daysBetween, median } from './pipeline-aging';

interface PipelineViewProps {
  coaches: Coach[];
  pipelineStages: PipelineStage[];
  onCoachClick: (coach: Coach) => void;
  onStatusChange: (coachId: string, status: CoachStatus) => void;
  onToggleStar: (coachId: string, currentStarred: boolean) => void;
  onBulkUpdate: (ids: string[], updates: Partial<Coach>) => Promise<boolean>;
  onRefresh: () => void;
  loading?: boolean;
  signs?: SignsByCoach;
  /** With onSelectionChange, each card gets a checkbox and the x key. */
  selectedIds?: Set<string>;
  onSelectionChange?: (ids: Set<string>) => void;
}

/** A stage can hold thousands, so a column starts short and grows on request. */
const FIRST = 8;
const MORE = 20;

const byImportance = (a: Coach, b: Coach) => Number(b.is_starred) - Number(a.is_starred) || b.priority - a.priority;

/** Null when the next stage means more than one thing (Closed is won, lost or nurture): then someone has to say which. */
function nextStatusAfter(stages: PipelineStage[], id: string): CoachStatus | null {
  const next = stages[stages.findIndex((s) => s.id === id) + 1];
  return next?.statuses.length === 1 ? next.statuses[0]! : null;
}

/** The coaches by stage. Drag a card, use its stage menu, or press Space on it to move it on. */
export function PipelineView({
  coaches, pipelineStages, onCoachClick, onStatusChange, onToggleStar, onBulkUpdate, onRefresh, loading = false, signs, selectedIds, onSelectionChange,
}: PipelineViewProps) {
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [shown, setShown] = useState<Record<string, number>>({});
  const [moving, setMoving] = useState(false);
  const [choice, setChoice] = useState<{ coach: Coach; stage: PipelineStage } | null>(null);
  // When each coach entered their stage. Falls back to updated_at when the read fails.
  const [ages, setAges] = useState<Record<string, StageAge>>({});
  useEffect(() => {
    let gone = false;
    void getStageAges().then((a) => { if (!gone) setAges(a); });
    return () => { gone = true; };
  }, []);

  const columns = useMemo(() => pipelineStages.map((stage) => {
    const list = coaches
      .filter((c) => stage.statuses.includes(c.status))
      .sort((a, b) => byImportance(a, b) || Date.parse(b.updated_at) - Date.parse(a.updated_at));
    const known = stage.id === 'closed' ? [] : list.flatMap((c) => (ages[c.id] ? [daysBetween(ages[c.id]!.stageSince)] : []));
    return { stage, list, typical: known.length ? Math.round(median(known)) : null };
  }), [coaches, pipelineStages, ages]);

  if (loading) return <div className="crm-card p-4"><SkeletonList rows={8} label="Loading coaches" /></div>;

  const drop = (coachId: string, stage: PipelineStage) => {
    setDragging(null);
    setOver(null);
    const coach = coaches.find((c) => c.id === coachId);
    // Back into the same column is not a move: writing one turned lost coaches into won ones.
    if (!coach || stage.statuses.includes(coach.status)) return;
    if (stage.statuses.length === 1) onStatusChange(coachId, stage.statuses[0]!);
    else setChoice({ coach, stage });
  };
  const startWith = async (count: number) => {
    setMoving(true);
    try {
      const first = [...coaches].sort((a, b) => byImportance(a, b) || a.name.localeCompare(b.name)).slice(0, count);
      await onBulkUpdate(first.map((c) => c.id), { status: 'contacted' });
      onRefresh();
    } finally {
      setMoving(false);
    }
  };
  const toggleSelect = onSelectionChange && ((id: string) => {
    const next = new Set(selectedIds);
    if (!next.delete(id)) next.add(id);
    onSelectionChange(next);
  });

  return (
    <div className="space-y-3">
      {coaches.length > 0 && coaches.every((c) => c.status === 'new_lead') && (
        <div className="crm-card flex flex-wrap items-center gap-x-4 gap-y-3 p-4">
          <div className="min-w-0 flex-1 basis-72">
            <h2 className="crm-card__title">Nobody here has been contacted yet</h2>
            <p className="crm-card__note">Already wrote to some of them? Move the first ones over in one go, starred and high priority first.</p>
          </div>
          <Button disabled={moving} onClick={() => void startWith(10)} className={CRM_PRIMARY_ACTION_CLASS}>Mark 10 as contacted</Button>
          <Button variant="ghost" disabled={moving} onClick={() => void startWith(25)} className={CRM_SECONDARY_ACTION_CLASS}>Mark 25</Button>
        </div>
      )}
      <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {columns.map(({ stage, list, typical }) => {
          const limit = shown[stage.id] ?? FIRST;
          const left = list.length - limit;
          return (
            <section
              key={stage.id}
              aria-label={`${stage.label} column, ${list.length} coaches`}
              data-over={over === stage.id || undefined}
              onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; setOver(stage.id); }}
              onDragLeave={() => setOver(null)}
              onDrop={(e) => { e.preventDefault(); drop(e.dataTransfer.getData('coachId'), stage); }}
              className="crm-column"
            >
              <div className="flex items-baseline gap-2 px-1.5 pt-0.5">
                <h2 className="crm-row-name">{stage.label}</h2>
                <span className="text-sm tabular-nums text-text-tertiary">{list.length.toLocaleString()}</span>
                {!!typical && <span className="ml-auto crm-card__note">Usually {typical === 1 ? '1 day' : `${typical} days`}</span>}
              </div>
              {list.length === 0 && <p className="px-1.5 pb-2 text-sm text-text-tertiary">Nobody at this stage.</p>}
              {list.slice(0, limit).map((coach) => (
                <StageCard
                  key={coach.id}
                  coach={coach}
                  signs={signs?.[coach.id]}
                  age={stage.id === 'closed' ? null : daysBetween(ages[coach.id]?.stageSince ?? coach.updated_at)}
                  roughAge={ages[coach.id]?.isSeed}
                  nudge={stage.id !== 'new'}
                  nextStatus={nextStatusAfter(pipelineStages, stage.id)}
                  dragging={dragging === coach.id}
                  onDrag={setDragging}
                  onDragEnd={() => { setDragging(null); setOver(null); }}
                  onOpen={() => onCoachClick(coach)}
                  onStatusChange={onStatusChange}
                  onToggleStar={onToggleStar}
                  selected={selectedIds?.has(coach.id) ?? false}
                  selecting={Boolean(selectedIds?.size)}
                  onToggleSelect={toggleSelect}
                />
              ))}
              {left > 0 && (
                <Button variant="ghost" onClick={() => setShown((p) => ({ ...p, [stage.id]: limit + MORE }))} className={cn(CRM_TERTIARY_ACTION_CLASS, 'w-full')}>
                  Show {Math.min(MORE, left)} more
                </Button>
              )}
            </section>
          );
        })}
      </div>

      <Dialog open={choice !== null} onOpenChange={(open) => { if (!open) setChoice(null); }}>
        {choice && (
          <DialogContent className="crm-dialog max-w-sm">
            <DialogTitle>Move to {choice.stage.label}</DialogTitle>
            <DialogDescription>How did it end with {choice.coach.name}?</DialogDescription>
            <div className="grid grid-cols-1 gap-2">
              {choice.stage.statuses.map((status) => (
                <Button
                  key={status}
                  variant="ghost"
                  aria-label={STATUS_CONFIG[status].label}
                  onClick={() => { onStatusChange(choice.coach.id, status); setChoice(null); }}
                  className={cn(CRM_SECONDARY_ACTION_CLASS, 'justify-start')}
                >
                  <StageWord stage={status} />
                </Button>
              ))}
            </div>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}

function StageCard({
  coach, signs, age, roughAge, nudge, nextStatus, dragging, onDrag, onDragEnd, onOpen, onStatusChange, onToggleStar, selected, selecting, onToggleSelect,
}: {
  coach: Coach;
  signs?: CoachSigns;
  /** Days in this stage. Null once closed: nobody ages there. */
  age: number | null;
  roughAge?: boolean;
  /** A long wait is worth a second look once the talking has started, not for someone never contacted. */
  nudge: boolean;
  nextStatus: CoachStatus | null;
  dragging: boolean;
  onDrag: (id: string) => void;
  onDragEnd: () => void;
  onOpen: () => void;
  onStatusChange: (coachId: string, status: CoachStatus) => void;
  onToggleStar: (coachId: string, currentStarred: boolean) => void;
  selected: boolean;
  selecting: boolean;
  onToggleSelect?: (coachId: string) => void;
}) {
  const [did] = signsOf(signs);
  const keys = [nextStatus && 'Press Space to move them on.', onToggleSelect && 'Press x to select.'].filter(Boolean).join(' ');
  return (
    <article
      draggable
      onDragStart={(e) => { e.dataTransfer.setData('coachId', coach.id); e.dataTransfer.effectAllowed = 'move'; onDrag(coach.id); }}
      onDragEnd={onDragEnd}
      data-selected={selected || undefined}
      className={cn('crm-stagecard group', dragging && 'opacity-40')}
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          {/* The name is the button, and the button is the whole card. */}
          <Button
            variant="ghost"
            aria-label={`${coach.name} at ${coach.school}. ${STATUS_CONFIG[coach.status]?.label ?? coach.status}. ${keys}`}
            aria-keyshortcuts={onToggleSelect ? 'x' : undefined}
            onClick={onOpen}
            onKeyDown={(e) => {
              if (e.key === ' ') {
                e.preventDefault();
                if (nextStatus) onStatusChange(coach.id, nextStatus);
              } else if (e.key.toLowerCase() === 'x' && onToggleSelect) {
                e.preventDefault();
                onToggleSelect(coach.id);
              }
            }}
            onKeyUp={(e) => { if (e.key === ' ') e.preventDefault(); }}
            className="crm-cover crm-row-name"
          >
            {coach.name}
          </Button>
          <p className="crm-row-line">{[coach.school, divisionWords(coach.division)].filter(Boolean).join(' · ')}</p>
        </div>
        {onToggleSelect && (
          <label className={cn('crm-checkkey relative z-1 -my-3 shrink-0', selecting ? 'opacity-100' : 'opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100')}>
            <span className="sr-only">{selected ? `Deselect ${coach.name}` : `Select ${coach.name}`}</span>
            <input type="checkbox" checked={selected} tabIndex={-1} onChange={() => onToggleSelect(coach.id)} className="crm-check" />
          </label>
        )}
      </div>
      <p className="crm-row-line mt-1.5" title={roughAge ? 'Roughly: stage changes have been tracked since July 20, 2026' : undefined}>
        {age !== null && <span className={nudge && agingTier(age) === 'stale' ? 'crm-late' : undefined}>{age === 0 ? 'New here today' : `${age === 1 ? '1 day' : `${age} days`} here`}, </span>}
        {/* What they did says more than when we last wrote. */}
        {did ? `${did.short.toLowerCase()} ${daysAgo(did.at).toLowerCase()}` : coach.last_contacted_at ? `contacted ${daysAgo(coach.last_contacted_at).toLowerCase()}` : 'never contacted'}
      </p>
      <div className="mt-1 flex items-center">
        <StageMenu stage={coach.status} who={coach.name} onChange={(s) => onStatusChange(coach.id, s)} className="crm-stage--small relative z-1 -ml-2" />
        {coach.priority > 0 && <span className="crm-row-when crm-late ml-1 self-center!">{PRIORITY_CONFIG[Math.min(coach.priority, 2)]!.label} priority</span>}
        <span className="ml-auto flex">
          {nextStatus && (
            <IconButton variant="default" tabIndex={-1} title={`Move to ${STATUS_CONFIG[nextStatus].label}`} onClick={() => onStatusChange(coach.id, nextStatus)} aria-label={`Advance ${coach.name} to next stage`}
              className="crm-stagecard__key opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100">
              <IconArrowRight size={16} aria-hidden />
            </IconButton>
          )}
          <IconButton variant="default" tabIndex={-1} onClick={() => onToggleStar(coach.id, coach.is_starred)} aria-label={coach.is_starred ? `Unstar ${coach.name}` : `Star ${coach.name}`} aria-pressed={coach.is_starred}
            className={cn('crm-stagecard__key', !coach.is_starred && 'opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100')}>
            <IconStar size={16} aria-hidden className={coach.is_starred ? 'crm-star' : undefined} />
          </IconButton>
        </span>
      </div>
    </article>
  );
}
