'use client';

/**
 * CoachPanel: one coach. When you last spoke, what they want, what comes next, and everything that has happened, in one
 * history. Opened from a name anywhere in the CRM, and by its own address (?coach=<id>).
 */
import { useEffect, useMemo, useState } from 'react';
import { format } from 'date-fns';
import { digitsOf } from '@/lib/crm/coach-pages/phone';
import { signsOf, type CoachSigns } from '@/lib/crm/coach-signs';
import { createClient } from '@/lib/supabase/client';
import { deleteCoachNote, updateCoachNote } from '@/app/golf/actions/crm-foundations';
import { getCoachStageHistory, type StageHistoryRow } from '@/app/golf/actions/crm-stage-history';
import { Sheet } from '@/components/fairway';
import { IconChevronDown, IconMoreHorizontal, IconStar } from '@/components/icons';
import { Button, IconButton } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { toast } from '@/components/ui/sonner';
import { cn } from '@/lib/utils';
import { CRM_ASSIGNEES, PRIORITY_CONFIG, STATUS_CONFIG, type Coach, type CoachStatus, type CrmAssignee } from '../../crm-config';
import { CRM_ICON_ACTION_CLASS, CRM_PRIMARY_ACTION_CLASS, CRM_SECONDARY_ACTION_CLASS, isSuppressedEmailStatus } from '../../page-contracts';
import type { TimelineItem } from '../../types/foundations';
import { daysAgo, divisionWords, programWords, roleWords } from '../coaches/coach-words';
import { StageMenu } from '../coaches/StageMenu';
import { errorText } from '../error-text';
import { useEmailKit } from '../email/email-kit';
import { MailText } from '../inbox/MailText';
import { askOf, stopButton, useWaiting, waitingKey } from '../inbox/use-waiting';
import { noteId, NoteDialog } from '../notes/NoteDialog';
import { CrmDialog, CrmDialogKeys } from '../shell/CrmDialog';
import { CrmSegmented } from '../shell/CrmSegmented';
import { Facts } from '../shell/Facts';
import { CrmAvatar, CrmCard } from '../shell/parts';
import { ToDoCard } from '../tasks/ToDoCard';
import { APP_FILTER, buildHistory, HISTORY_FILTERS, type HistoryFilter, pickHistory, stageItems, summarizeHistory, totals } from '../timeline/build-history';
import { coachInsights } from '../timeline/coach-insights';
import { HistoryList } from '../timeline/HistoryList';
import { lastWords, useHistory } from '../timeline/use-history';
import { lateness } from '../today/today-plan';
import { DetailsCard } from './DetailsCard';
import { EditCoachDialog } from './EditCoachDialog';
import { LogContactDialog } from './LogContactDialog';
import type { ContactKind } from './log-contact';
import { NextStepFact } from './NextStepFact';
import { CrmNotice } from '../shell/CrmNotice';

/** Columns the list leaves out because they are long and only read here. */
const DETAIL_COLUMNS = 'internal_comments, budget_range, timezone, best_contact_method, best_contact_time, athletics_url, source, cell_phone, page_check:crm_coach_page_checks(listed, page_url, checked_at, last_listed_at)';

const EMPTY: Record<HistoryFilter, string> = {
  all: 'Never contacted. No email, call, reply or demo visit is on record.',
  contact: 'Never contacted. No email, call, reply or demo visit is on record.',
  notes: 'No notes yet.',
  tasks: 'No finished tasks yet.',
  app: 'The app has not emailed them.',
};

/** The coach has a contact date, but nothing was logged with it. */
const NO_RECORD = 'Nothing is on record about that contact.';

const stageLabel = (stage: string) => STATUS_CONFIG[stage as CoachStatus]?.label ?? stage;
const latest = (a: string | null, b: string | null) => (!a || (b && Date.parse(b) > Date.parse(a)) ? b : a);

interface CoachPanelProps {
  coach: Coach;
  signs?: CoachSigns;
  onClose: () => void;
  /** Resolves false when it didn't save. */
  onUpdate: (updates: Partial<Coach>) => Promise<boolean>;
  /** Set for an archived coach. The panel then only shows them, and offers this. */
  onBringBack?: () => Promise<void>;
  onSetAssignee: (coachId: string, assignee: CrmAssignee | null) => void;
  onOpenSchool: (school: string) => void;
  onSchedule: (coach: Coach) => void;
  /** Bumped when a meeting was booked or changed, so the history shows it. */
  refreshKey: number;
  /** Someone waiting was answered or taken off the list. */
  onAnswered: () => void;
}

export function CoachPanel({ coach: row, signs, onClose, onUpdate, onBringBack, onOpenSchool, refreshKey, ...props }: CoachPanelProps) {
  const [extra, setExtra] = useState<Partial<Coach> | null>(null);
  const [noExtra, setNoExtra] = useState(false);
  const coach = useMemo<Coach>(() => ({ ...row, ...extra }), [row, extra]);
  const [stages, setStages] = useState<StageHistoryRow[]>([]);
  const [logged, setLogged] = useState(0);
  const [filter, setFilter] = useState<HistoryFilter>('all');
  const [dialog, setDialog] = useState<'edit' | ContactKind | null>(null);
  const [editNote, setEditNote] = useState<TimelineItem | null>(null);
  const [dropNote, setDropNote] = useState<TimelineItem | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setExtra(null);
    setNoExtra(false);
    createClient().from('crm_coaches').select(DETAIL_COLUMNS).eq('id', row.id).maybeSingle().then(({ data, error }) => {
      if (cancelled) return;
      if (data) return setExtra(data as unknown as Partial<Coach>);
      setNoExtra(true);
      if (error) toast.error('Some details didn’t load', 'Close this coach and open them again.');
    });
    return () => { cancelled = true; };
  }, [row.id]);

  const state = useHistory([coach.id], refreshKey + logged);
  useEffect(() => {
    let cancelled = false;
    void getCoachStageHistory(coach.id).then((rows) => { if (!cancelled) setStages(rows); });
    return () => { cancelled = true; };
  }, [coach.id, coach.status]);

  const list = useWaiting({ refreshKey, onChanged: props.onAnswered });
  const asked = list.waiting?.find((w) => w.coachId === coach.id);
  // An archived coach is answered once they are back.
  const waiting = onBringBack ? undefined : asked;

  const items = state.history?.items;
  const entries = useMemo(
    () => pickHistory(
      buildHistory([...(items ?? []), ...stageItems(stages, stageLabel)].sort((a, b) => Date.parse(b.occurred_at) - Date.parse(a.occurred_at))),
      filter,
    ),
    [items, stages, filter],
  );
  const summary = useMemo(() => summarizeHistory(items ?? []), [items]);

  const filters = items?.some((i) => i.source === 'app_mail') ? [...HISTORY_FILTERS, APP_FILTER] : HISTORY_FILTERS;
  const { write, coaches } = useEmailKit();
  // "No answer" can only be said when everything was read.
  const whole = state.history?.failedSources.length === 0 ? items : undefined;
  const insights = useMemo(() => {
    if (!whole || onBringBack) return [];
    const school = row.school.trim().toLowerCase();
    const about = coachInsights({ items: whole, coach: row, colleagues: coaches.filter((c) => c.school.trim().toLowerCase() === school) });
    // The green box above says it already, with the message.
    return waiting ? about.filter((i) => i.id !== 'unanswered') : about;
  }, [whole, onBringBack, row, coaches, waiting]);

  const update = (updates: Partial<Coach>) => {
    const keys = Object.keys(updates).filter((key) => extra && key in extra) as Array<keyof Coach>;
    const put = (from: Partial<Coach> | null) => setExtra((prev) => (keys.length > 0 ? { ...prev, ...Object.fromEntries(keys.map((key) => [key, from?.[key]])) } : prev));
    put(updates);
    void onUpdate(updates).then((saved) => { if (!saved) put(extra); });
  };
  const reloadHistory = () => setLogged((n) => n + 1);
  const onNote = async (work: () => Promise<unknown>, failed: string) => {
    setBusy(true);
    try {
      await work();
      reloadHistory();
      setDropNote(null);
    } catch (err) {
      toast.error(failed, errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const lastContact = latest(summary.lastContactAt, coach.last_contacted_at);
  // The history is read as the panel opens, so a reply in it can be newer than the list's.
  const lastReply = latest(summary.lastReplyAt, signs?.replied_at ?? null);
  const [did] = signsOf({ asked_at: null, toured_at: null, opened_at: null, ...signs, replied_at: lastReply });
  const now = new Date();
  const late = coach.next_follow_up_at && Date.parse(coach.next_follow_up_at) < now.getTime() ? lateness(coach.next_follow_up_at, now) : null;
  const day = (iso: string | null) => (iso ? format(new Date(iso), 'MMM d, yyyy') : undefined);
  const nextAction = items?.find((i) => i.source === 'contact_log' && i.metadata.next_action)?.metadata.next_action as string | undefined;

  const blocked = isSuppressedEmailStatus(coach.email_status);
  const canEmail = !!coach.email && !blocked;
  const mainKey = waiting ? CRM_SECONDARY_ACTION_CLASS : CRM_PRIMARY_ACTION_CLASS;

  return (
    <Sheet open onOpenChange={(open) => { if (!open) onClose(); }} side="right" mobileSide="bottom" title={coach.name} customTitle className="crm-panel">
      <div className="crm-panel__top">
        <CrmAvatar name={coach.name} size={56} />
        <div className="min-w-0 flex-1">
          <Sheet.Title className="crm-section wrap-anywhere">{coach.name}</Sheet.Title>
          <p className="text-sm leading-5">
            <Button variant="ghost" onClick={() => onOpenSchool(coach.school)} aria-label={`Everyone at ${coach.school}`} className="crm-plain">{coach.school}</Button>
          </p>
          <p className="text-sm leading-5 text-text-tertiary">{[roleWords(coach), divisionWords(coach.division), programWords(coach.program), coach.conference].filter(Boolean).join(', ')}</p>
        </div>
        {!onBringBack && <IconButton
          variant="default"
          aria-label={coach.is_starred ? 'Remove star' : 'Star'}
          aria-pressed={coach.is_starred}
          onClick={() => update({ is_starred: !coach.is_starred })}
          className={cn(CRM_ICON_ACTION_CLASS, 'crm-panel__star')}
        >
          <IconStar size={18} aria-hidden className={coach.is_starred ? 'fill-fw-warning text-fw-warning' : undefined} />
        </IconButton>}
      </div>

      <Sheet.Body className="crm-panel__body" data-vaul-no-drag="">
        {onBringBack ? (
          <CrmNotice title="Archived" action={<Button variant="ghost" disabled={busy} onClick={() => { setBusy(true); void onBringBack().finally(() => setBusy(false)); }} className={CRM_SECONDARY_ACTION_CLASS}>Bring back</Button>}>
            {asked
              ? `${askOf(asked)} ${daysAgo(asked.at).toLowerCase()}.${asked.stop ? '' : ' Bring them back to answer.'}`
              : 'They are in no list and get no email. Everything said to them is still here.'}
          </CrmNotice>
        ) : <div className="-ml-2 flex flex-wrap items-center gap-x-1">
          <StageMenu stage={coach.status} who={coach.name} onChange={(status) => update({ status })} />
          <Choice label={`Owner of ${coach.name}`} value={coach.assigned_to ?? 'No owner'} options={[...CRM_ASSIGNEES, null].map((who) => [who, who ?? 'Nobody'])} current={coach.assigned_to ?? null} onChange={(who) => props.onSetAssignee(coach.id, who as CrmAssignee | null)} />
          <Choice label={`Priority of ${coach.name}`} value={coach.priority > 0 ? `${PRIORITY_CONFIG[coach.priority]?.label ?? 'High'} priority` : 'Normal priority'} options={[0, 1, 2].map((p) => [p, PRIORITY_CONFIG[p]!.label])} current={coach.priority} onChange={(priority) => update({ priority })} />
        </div>}

        {list.error && (
          <CrmNotice tone="warning" title="Couldn’t check if they are waiting for an answer" action={<Button variant="ghost" onClick={list.reload} className={CRM_SECONDARY_ACTION_CLASS}>Try again</Button>}>{list.error}</CrmNotice>
        )}
        {waiting && (
          <section aria-label="Waiting for an answer" className="crm-waiting">
            <p className="crm-strong">{askOf(waiting)} {daysAgo(waiting.at).toLowerCase()}</p>
            {waiting.text && <MailText text={waiting.text} empty="" />}
            <div className="flex flex-wrap gap-2">
              {!waiting.stop && <Button variant="ghost" onClick={() => write({ coachId: coach.id, waiting })} className={CRM_PRIMARY_ACTION_CLASS}>Answer</Button>}
              <Button variant="ghost" disabled={list.busy === waitingKey(waiting)} onClick={waiting.stop ? stopButton(waiting, list).run : () => void list.handle(waiting, 'answered')} className={CRM_SECONDARY_ACTION_CLASS}>{waiting.stop ? stopButton(waiting, list).label : 'Already answered'}</Button>
            </div>
          </section>
        )}

        <Facts
          facts={[
            { label: 'Last contacted', value: lastWords(state, lastContact), note: day(lastContact) },
            { label: 'Last reply', value: lastWords(state, lastReply), note: did && did.at !== lastReply ? `${did.label} ${daysAgo(did.at).toLowerCase()}` : day(lastReply) },
            {
              label: 'Next step',
              value: onBringBack ? 'None' : <NextStepFact name={coach.name} at={coach.next_follow_up_at} onChange={(at) => update({ next_follow_up_at: at })} />,
              note: late && late !== 'Today' ? <span className="crm-late">{late}</span> : nextAction,
            },
          ]}
          more={insights.length > 0 && (
            <ul aria-label="Good to know" className="crm-insights">
              {insights.map((i) => <li key={i.id} data-act={i.act || undefined}>{i.text}</li>)}
            </ul>
          )}
        />

        {blocked && coach.email && (
          <CrmNotice tone="warning" title={coach.email_status === 'blocked' ? 'On the do-not-email list' : coach.email_status === 'unsubscribed' ? 'They unsubscribed' : coach.email_status === 'bounced' ? 'Their email bounces' : 'They marked an email as spam'}>
            {coach.email_status === 'bounced' ? 'Find a working address, or call them.' : 'Don’t email them again unless they write first.'}
          </CrmNotice>
        )}

        {!onBringBack && <div className="flex gap-2">
          {canEmail && <Button variant="ghost" onClick={() => write({ coachId: coach.id })} className={cn(mainKey, 'flex-1')}>Email</Button>}
          {!coach.email && <Button variant="ghost" onClick={() => setDialog('edit')} className={cn(mainKey, 'flex-1')}>Add an email</Button>}
          <Button variant="ghost" onClick={() => setDialog('call')} className={cn(blocked ? mainKey : CRM_SECONDARY_ACTION_CLASS, 'flex-1')}>Log</Button>
          <Button variant="ghost" onClick={() => props.onSchedule(coach)} className={cn(CRM_SECONDARY_ACTION_CLASS, 'flex-1')}>Schedule</Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <IconButton variant="default" aria-label={`More for ${coach.name}`} className={cn(CRM_ICON_ACTION_CLASS, 'shrink-0')}><IconMoreHorizontal size={18} aria-hidden /></IconButton>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="crm-menu w-56">
              <DropdownMenuItem onSelect={() => setDialog('note')}>Add a note</DropdownMenuItem>
              {canEmail && <DropdownMenuItem asChild><a href={`mailto:${coach.email}`}>Email from another app</a></DropdownMenuItem>}
              {coach.phone && digitsOf(coach.phone) !== digitsOf(coach.cell_phone) && <DropdownMenuItem asChild><a href={`tel:${coach.phone}`}>Call {coach.phone}</a></DropdownMenuItem>}
              {coach.cell_phone && <DropdownMenuItem asChild><a href={`tel:${coach.cell_phone}`}>Call their cell, {coach.cell_phone}</a></DropdownMenuItem>}
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => onOpenSchool(coach.school)}>Everyone at this school</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setDialog('edit')}>Edit details</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>}

        {!onBringBack && <ToDoCard coachId={coach.id} onFinished={reloadHistory} />}

        <CrmCard title="History" note={totals(summary)}>
          <div className="px-4 pb-3">
            <CrmSegmented kind="choice" label="Show" value={filter} options={filters} onChange={setFilter} />
          </div>
          <HistoryList
            key={filter}
            state={state}
            entries={entries}
            empty={lastContact && (filter === 'all' || filter === 'contact') ? NO_RECORD : EMPTY[filter]}
            actionFor={(item) => !onBringBack && item.source === 'note' && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <IconButton variant="default" aria-label="More for this note" className={CRM_ICON_ACTION_CLASS}><IconMoreHorizontal size={16} aria-hidden /></IconButton>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="crm-menu">
                  <DropdownMenuItem onSelect={() => setEditNote(item)}>Edit</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => void onNote(() => updateCoachNote(noteId(item), { is_pinned: !item.metadata.is_pinned }), 'Couldn’t move the note')}>
                    {item.metadata.is_pinned ? 'Don’t keep at the top' : 'Keep at the top'}
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setDropNote(item)} className="text-fw-danger-ink">Delete</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          />
        </CrmCard>

        <DetailsCard coach={coach} onEdit={onBringBack ? undefined : () => setDialog('edit')} onUpdate={onBringBack ? undefined : update} />

        {dialog === 'edit' && <EditCoachDialog coach={coach} details={extra ? 'ready' : noExtra ? 'failed' : 'loading'} onClose={() => setDialog(null)} onSave={update} />}
        {dialog && dialog !== 'edit' && (
          <LogContactDialog
            coach={coach}
            kind={dialog}
            onClose={() => setDialog(null)}
            onLogged={(updates) => { if (Object.keys(updates).length > 0) update(updates); reloadHistory(); }}
          />
        )}
        {editNote && <NoteDialog item={editNote} onClose={() => setEditNote(null)} onSaved={reloadHistory} />}
        {dropNote && (
          <CrmDialog
            title="Delete this note?"
            note="It can’t be brought back."
            width="sm"
            onClose={() => setDropNote(null)}
            footer={<CrmDialogKeys onCancel={() => setDropNote(null)} save="Delete" busy={busy} onSave={() => void onNote(() => deleteCoachNote(noteId(dropNote)), 'Couldn’t delete the note')} />}
          >
            <p className="line-clamp-4 whitespace-pre-wrap text-sm leading-5">{dropNote.body}</p>
          </CrmDialog>
        )}
      </Sheet.Body>
    </Sheet>
  );
}

/** A quiet word that opens a menu. */
function Choice<V extends string | number | null>({ label, value, options, current, onChange }: {
  label: string;
  value: string;
  options: ReadonlyArray<readonly [V, string]>;
  current: V;
  onChange: (value: V) => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" aria-label={`${label}: ${value}`} className="min-h-11 gap-1.5 rounded-fw-sm px-2 py-0 text-sm font-normal text-text-secondary hover:bg-surface-tint lg:min-h-8">
          {value} <IconChevronDown size={14} aria-hidden className="text-text-tertiary" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="crm-menu">
        {options.map(([option, words]) => (
          <DropdownMenuItem key={String(option)} selected={option === current} onSelect={() => { if (option !== current) onChange(option); }}>{words}</DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
