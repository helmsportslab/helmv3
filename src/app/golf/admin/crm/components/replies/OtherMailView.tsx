'use client';

/**
 * OtherMailView: Inbox, Other. Messages from addresses no coach has: file one
 * under a coach, or clear it. Newsletters stay folded away.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { format, formatDistanceToNowStrict } from 'date-fns';
import { IconCheck, IconChevronDown } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from '@/components/ui/sonner';
import { EmptyState, SkeletonList } from '@/components/fairway';
import { cn } from '@/lib/utils';
import {
  linkUnmatchedToCoach,
  listUnmatchedMail,
  markUnmatchedReviewed,
  type SuggestedCoach,
  type UnmatchedMail,
} from '@/app/golf/actions/crm-unmatched';
import { CRM_SECONDARY_ACTION_CLASS } from '../../page-contracts';
import { errorText } from '../error-text';
import { MailFrame, MailRow, PaneHead } from '../inbox/MailFrame';
import { CrmAvatar } from '../shell/parts';
import { CrmNotice } from '../shell/CrmNotice';

export interface LinkableCoach extends SuggestedCoach {
  email: string | null;
}

interface OtherMailViewProps {
  coaches: LinkableCoach[];
  /** The number of messages waiting changed, so the Inbox badge is stale. */
  onChanged?: () => void;
}

export function OtherMailView({ coaches, onChanged }: OtherMailViewProps) {
  const [mail, setMail] = useState<UnmatchedMail[] | null>(null);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [showBulk, setShowBulk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [chosen, setChosen] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const feed = await listUnmatchedMail();
      setMail(feed.mail);
      setTotal(feed.total);
    } catch (err) {
      setError(errorText(err));
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const people = useMemo(() => (mail ?? []).filter((m) => m.kind !== 'bulk'), [mail]);
  const bulk = useMemo(() => (mail ?? []).filter((m) => m.kind === 'bulk'), [mail]);

  const run = async (ids: string[], work: () => Promise<void>, done: string) => {
    setBusy(true);
    try {
      await work();
      const gone = new Set(ids);
      setMail((prev) => (prev ?? []).filter((m) => !gone.has(m.id)));
      setTotal((n) => Math.max(0, n - ids.length));
      toast.success(done);
      // More are waiting than one page holds: fetch the ones this made room for.
      if (total > (mail?.length ?? 0)) void load();
      onChanged?.();
    } catch (err) {
      toast.error('That didn’t save', errorText(err));
    } finally {
      setBusy(false);
    }
  };
  const review = (ids: string[]) =>
    run(ids, () => markUnmatchedReviewed(ids), ids.length === 1 ? 'Cleared' : `${ids.length} messages cleared`);
  const link = (id: string, coach: SuggestedCoach) =>
    run([id], async () => {
      const refused = await linkUnmatchedToCoach(id, coach.id);
      if (refused) throw new Error(refused.error);
    }, `Filed as a reply from ${coach.name}`);

  if (error) {
    return (
      <CrmNotice
        tone="danger"
        title="Couldn’t load this mail"
        action={<Button variant="ghost" onClick={() => void load()} className={CRM_SECONDARY_ACTION_CLASS}>Try again</Button>}
      >
        {error}
      </CrmNotice>
    );
  }
  if (!mail) return <div className="crm-card p-4"><SkeletonList rows={6} label="Loading other mail" /></div>;
  if (mail.length === 0) {
    return (
      <div className="crm-card">
        <EmptyState variant="subtle" icon={<IconCheck size={20} />} title="Nothing to file" description="Mail from people outside the CRM shows here within the hour." />
      </div>
    );
  }

  const found = mail.find((m) => m.id === chosen);
  const selected = found ?? people[0];
  const rowOf = (m: UnmatchedMail) => (
    <MailRow
      key={m.id}
      name={m.from}
      when={formatDistanceToNowStrict(new Date(m.receivedAt))}
      waiting={m.kind !== 'bulk'}
      selected={m === selected}
      line={
        <>
          <span className="block truncate text-text-primary">{m.subject || 'No subject'}</span>
          <span className="block truncate">{m.body.trim().replace(/\s+/g, ' ')}</span>
        </>
      }
      onSelect={() => { setChosen(m.id); setOpen(true); }}
    />
  );
  return (
    <MailFrame
      label="Other mail"
      open={open && found !== undefined}
      list={
        <>
          {people.length > 0 ? <ul>{people.map(rowOf)}</ul> : <p className="crm-card__empty pt-4">No mail from people is waiting.</p>}
          {bulk.length > 0 && (
            <>
              <div className="flex items-center border-t border-border-subtle pr-3">
                <Button variant="ghost" aria-expanded={showBulk} onClick={() => setShowBulk((v) => !v)} className="crm-more border-t-0">
                  <span className="flex-1 text-left">Newsletters and alerts ({bulk.length})</span>
                  <IconChevronDown size={16} aria-hidden className={cn('transition-transform', showBulk && 'rotate-180')} />
                </Button>
                <Button variant="ghost" disabled={busy} onClick={() => review(bulk.map((m) => m.id))} className={cn(CRM_SECONDARY_ACTION_CLASS, 'shrink-0')}>
                  Clear all
                </Button>
              </div>
              {showBulk && <ul>{bulk.map(rowOf)}</ul>}
            </>
          )}
          {total > mail.length && (
            <p className="px-4 py-3 text-[13px] text-text-tertiary">The newest {mail.length} of {total}. Clear some to see the rest.</p>
          )}
        </>
      }
      pane={
        selected ? (
          <MailPane
            key={selected.id}
            mail={selected}
            coaches={coaches}
            busy={busy}
            onBack={() => setOpen(false)}
            onReview={() => review([selected.id])}
            onLink={(c) => link(selected.id, c)}
          />
        ) : (
          <p className="crm-card__empty pt-4">Pick a message to read it.</p>
        )
      }
    />
  );
}

function MailPane({ mail, coaches, busy, onBack, onReview, onLink }: {
  mail: UnmatchedMail;
  coaches: LinkableCoach[];
  busy: boolean;
  onBack: () => void;
  onReview: () => void;
  onLink: (coach: SuggestedCoach) => void;
}) {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const choices: SuggestedCoach[] = q
    ? coaches.filter((c) => `${c.name} ${c.school} ${c.email ?? ''}`.toLowerCase().includes(q)).slice(0, 6)
    : mail.suggestions;

  return (
    <>
      <PaneHead name={mail.subject || 'No subject'} line={`${mail.from} · ${format(new Date(mail.receivedAt), 'MMM d, yyyy')}`} avatar={false} onBack={onBack}>
        <Button variant="ghost" disabled={busy} onClick={onReview} className={CRM_SECONDARY_ACTION_CLASS}>
          <IconCheck size={16} aria-hidden /> Clear
        </Button>
      </PaneHead>
      <div className="crm-mail__body">
        <article className="crm-letter">
          <p className="whitespace-pre-wrap text-[15px] leading-[23px] text-text-primary wrap-anywhere">{mail.body || 'This message has no text.'}</p>
        </article>
        <section aria-label="File under a coach" className="space-y-3">
          <label htmlFor={`link-${mail.id}`} className="crm-section block">File under a coach</label>
          <Input
            id={`link-${mail.id}`}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by name, school or email"
          />
          {choices.length > 0 ? (
            <ul className="crm-rows -mx-4">
              {choices.map((c) => (
                <li key={c.id}>
                  <Button variant="ghost" disabled={busy} onClick={() => onLink(c)} aria-label={`File under ${c.name}, ${c.school}`} className="crm-person">
                    <CrmAvatar name={c.name} size={32} />
                    <span className="min-w-0 flex-1">
                      <span className="crm-row-name">{c.name}</span>
                      <span className="crm-row-line">{c.school}</span>
                    </span>
                    <span className="text-sm font-semibold text-accent-700">File</span>
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            q && <p className="text-sm text-text-tertiary">No coach matches.</p>
          )}
        </section>
      </div>
    </>
  );
}
