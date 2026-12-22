'use client';

/**
 * WaitingView: Inbox, Waiting. Everyone who asked for a demo, wrote back or toured the demo and never got a personal
 * answer. Someone leaves the list when a personal email or call to them is on record.
 */
import { useState } from 'react';
import { format } from 'date-fns';
import { IconCheck, IconMoreHorizontal } from '@/components/icons';
import { Button, IconButton } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { EmptyState, InlineNotice, SkeletonList } from '@/components/fairway';
import type { WaitingItem } from '@/lib/crm/activity-model';
import { CRM_ICON_ACTION_CLASS, CRM_PRIMARY_ACTION_CLASS, CRM_SECONDARY_ACTION_CLASS } from '../../page-contracts';
import { CoachTimeline } from '../timeline/CoachTimeline';
import { MailFrame, MailRow, PaneHead } from './MailFrame';
import { age, answerHref, useWaiting, waitingKey, WAITING_WORDS, whoIs, type InboxCoach, type WaitingList } from './use-waiting';

interface WaitingViewProps {
  coaches: InboxCoach[];
  /** Who to open on, when Today sent the operator here for one person. */
  person?: string | null;
  onOpenCoach: (coachId: string) => void;
  onLogContact?: (coachId: string) => void;
  /** Someone was answered, dismissed or added, so the badge is stale. */
  onChanged?: () => void;
  /** A coach was created here, so the page's coach list is stale. */
  onCoachAdded?: () => void;
  /** Bump to reload, for example after a call was logged in the coach panel. */
  refreshKey?: number;
}

export function WaitingView({ coaches, person = null, onOpenCoach, onLogContact, onChanged, onCoachAdded, refreshKey }: WaitingViewProps) {
  const list = useWaiting({ refreshKey, onChanged, onCoachAdded });
  const [chosen, setChosen] = useState<string | null>(person);
  const [open, setOpen] = useState(person !== null);
  const { waiting, error, reload } = list;

  if (error) {
    return (
      <InlineNotice
        tone="danger"
        title="Couldn’t work out who is waiting"
        action={<Button variant="ghost" onClick={reload} className={CRM_SECONDARY_ACTION_CLASS}>Try again</Button>}
      >
        {error}
      </InlineNotice>
    );
  }
  if (!waiting) return <div className="crm-card p-4"><SkeletonList rows={6} label="Loading who is waiting" /></div>;
  if (waiting.length === 0) {
    return (
      <div className="crm-card">
        <EmptyState variant="subtle" icon={<IconCheck size={20} />} title="Everyone has an answer" description="New requests, replies and demo visits show here." />
      </div>
    );
  }

  const coachOf = (item: WaitingItem) => coaches.find((c) => c.id === item.coachId);
  const found = waiting.find((w) => waitingKey(w) === chosen);
  const item = found ?? waiting[0]!;
  return (
    <MailFrame
      label="Waiting for an answer"
      // The open person can leave the list: they were answered.
      open={open && found !== undefined}
      list={
        <ul>
          {waiting.map((w) => (
            <MailRow
              key={waitingKey(w)}
              name={whoIs(w, coachOf(w)).name}
              when={age(w.at)}
              waiting
              selected={w === item}
              line={
                <>
                  <span className="block truncate">{[WAITING_WORDS[w.kind], whoIs(w, coachOf(w)).school].filter(Boolean).join(' · ')}</span>
                  <span className="block truncate text-text-primary">{w.text?.trim().replace(/\s+/g, ' ') || 'No message'}</span>
                </>
              }
              onSelect={() => { setChosen(waitingKey(w)); setOpen(true); }}
            />
          ))}
        </ul>
      }
      pane={
        <WaitingPane
          key={waitingKey(item)}
          item={item}
          coach={coachOf(item)}
          list={list}
          refreshKey={refreshKey}
          onBack={() => setOpen(false)}
          onOpenCoach={onOpenCoach}
          onLogContact={onLogContact}
        />
      }
    />
  );
}

function WaitingPane({ item, coach, list, refreshKey, onBack, onOpenCoach, onLogContact }: {
  item: WaitingItem;
  coach: InboxCoach | undefined;
  list: WaitingList;
  refreshKey?: number;
  onBack: () => void;
  onOpenCoach: (coachId: string) => void;
  onLogContact?: (coachId: string) => void;
}) {
  const { name, school } = whoIs(item, coach);
  const busy = list.busy === waitingKey(item);
  const known = item.coachId && !item.archived ? item.coachId : null;
  // Somebody the CRM can't open yet has to be added first, so that is the main button.
  const first = item.archived
    ? { label: 'Bring back from the archive', run: () => list.restore(item) }
    : !item.coachId && item.kind !== 'reply'
      ? { label: 'Add to CRM', run: () => list.add(item) }
      : null;
  const reply = (
    <Button asChild variant="ghost" className={first ? CRM_SECONDARY_ACTION_CLASS : CRM_PRIMARY_ACTION_CLASS}>
      <a href={answerHref(item)} target="_blank" rel="noreferrer">{item.messageId ? 'Reply in Gmail' : 'Email in Gmail'}</a>
    </Button>
  );
  const menu = [
    known && { label: 'Open coach', run: () => onOpenCoach(known) },
    known && onLogContact && { label: 'Log a call or meeting', run: () => onLogContact(known) },
    item.kind !== 'reply' && { label: 'Not a lead', run: () => void list.handle(item, 'not_a_lead') },
  ].filter((m): m is { label: string; run: () => void } => !!m);

  return (
    <>
      <PaneHead name={name} line={[school, item.email].filter(Boolean).join(' · ')} onBack={onBack}>
        {first && <Button variant="ghost" disabled={busy} onClick={() => void first.run()} className={CRM_PRIMARY_ACTION_CLASS}>{first.label}</Button>}
        {reply}
        {item.kind !== 'visit' && (
          <Button variant="ghost" disabled={busy} onClick={() => void list.handle(item, 'answered')} className={CRM_SECONDARY_ACTION_CLASS}>Already answered</Button>
        )}
        {menu.length > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <IconButton variant="default" aria-label={`More for ${name}`} disabled={busy} className={CRM_ICON_ACTION_CLASS}>
                <IconMoreHorizontal size={18} aria-hidden />
              </IconButton>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="crm-menu">
              {menu.map((m) => <DropdownMenuItem key={m.label} onSelect={m.run}>{m.label}</DropdownMenuItem>)}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </PaneHead>
      <div className="crm-mail__body">
        <article className="crm-letter">
          <p className="text-[13px] leading-[18px] text-text-secondary">
            {WAITING_WORDS[item.kind]} on <time dateTime={item.at}>{format(new Date(item.at), 'MMM d, yyyy')}</time>, {age(item.at)} ago
          </p>
          {item.subject && <p className="mt-2 text-[15px] font-semibold leading-[22px] text-text-primary">{item.subject}</p>}
          <p className="mt-2 whitespace-pre-line text-[15px] leading-[23px] text-text-primary wrap-anywhere">
            {item.text?.trim().replace(/\n\s*\n+/g, '\n\n') || 'They left no message.'}
          </p>
        </article>
        <p className="text-sm text-text-secondary">
          {item.massEmailSince
            ? `Only a mass email since, on ${format(new Date(item.massEmailSince), 'MMM d')}.`
            : 'Nothing sent since.'}
        </p>
        {known && (
          <section aria-label="History" className="space-y-3">
            <h3 className="crm-section">History</h3>
            <CoachTimeline coachId={known} refreshKey={refreshKey} />
          </section>
        )}
      </div>
    </>
  );
}
