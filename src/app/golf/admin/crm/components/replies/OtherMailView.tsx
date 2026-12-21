'use client';

/**
 * OtherMailView — Inbox → Other mail. Messages from addresses no coach has:
 * file one under a coach, or clear it. Newsletters stay folded away.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { formatDistanceToNow } from 'date-fns';
import { IconCheck, IconChevronDown, IconMail } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from '@/components/ui/sonner';
import { EmptyState, InlineNotice, SkeletonList, StatusPill, Surface } from '@/components/fairway';
import { cn } from '@/lib/utils';
import {
  linkUnmatchedToCoach,
  listUnmatchedMail,
  markUnmatchedReviewed,
  type SuggestedCoach,
  type UnmatchedMail,
} from '@/app/golf/actions/crm-unmatched';
import { CRM_SECONDARY_ACTION_CLASS, CRM_TERTIARY_ACTION_CLASS } from '../../page-contracts';
import { errorText } from '../error-text';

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
      <InlineNotice
        tone="danger"
        title="Couldn’t load this mail"
        action={<Button variant="ghost" onClick={() => void load()} className={CRM_SECONDARY_ACTION_CLASS}>Try again</Button>}
      >
        {error}
      </InlineNotice>
    );
  }
  if (!mail) return <SkeletonList rows={4} label="Loading other mail" />;

  return (
    <div className="space-y-4">
      <p className="max-w-prose text-sm text-text-secondary">
        Mail sent to the outreach mailbox from an address that isn&rsquo;t in the CRM. File it under a coach, or clear it.
      </p>
      {people.length === 0 ? (
        <Surface>
          <EmptyState variant="subtle" icon={<IconCheck size={20} />} title="Nothing waiting" description="New mail from people outside the CRM shows here within the hour." />
        </Surface>
      ) : (
        <ul className="space-y-2">
          {people.map((m) => (
            <MailItem key={m.id} mail={m} coaches={coaches} busy={busy} onReview={() => review([m.id])} onLink={(c) => link(m.id, c)} />
          ))}
        </ul>
      )}
      {bulk.length > 0 && (
        <Surface padding="none">
          <div className="flex flex-wrap items-center gap-2 px-2 py-2">
            <Button
              variant="ghost"
              aria-expanded={showBulk}
              onClick={() => setShowBulk((v) => !v)}
              className={cn(CRM_TERTIARY_ACTION_CLASS, 'flex-1 justify-start')}
            >
              <IconChevronDown size={16} aria-hidden className={cn('transition-transform', showBulk && 'rotate-180')} />
              Newsletters and alerts ({bulk.length})
            </Button>
            <Button variant="ghost" disabled={busy} onClick={() => review(bulk.map((m) => m.id))} className={CRM_SECONDARY_ACTION_CLASS}>
              Clear all
            </Button>
          </div>
          {showBulk && (
            <ul className="divide-y divide-border-subtle border-t border-border-subtle">
              {bulk.map((m) => (
                <li key={m.id} className="px-4 py-2.5">
                  <p className="truncate text-sm text-text-primary">{m.subject || '(no subject)'}</p>
                  <p className="truncate text-xs text-text-tertiary">{m.from} · {ago(m.receivedAt)}</p>
                </li>
              ))}
            </ul>
          )}
        </Surface>
      )}
      {total > mail.length && (
        <p className="text-sm text-text-tertiary">Showing the newest {mail.length} of {total}. Clear some to see the rest.</p>
      )}
    </div>
  );
}

function ago(iso: string): string {
  return formatDistanceToNow(new Date(iso), { addSuffix: true });
}

function MailItem({ mail, coaches, busy, onReview, onLink }: {
  mail: UnmatchedMail;
  coaches: LinkableCoach[];
  busy: boolean;
  onReview: () => void;
  onLink: (coach: SuggestedCoach) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const choices: SuggestedCoach[] = q
    ? coaches.filter((c) => `${c.name} ${c.school} ${c.email ?? ''}`.toLowerCase().includes(q)).slice(0, 6)
    : mail.suggestions;

  return (
    <li>
      <Surface padding="none" className="overflow-hidden">
        <Button
          variant="ghost"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className="flex w-full items-start justify-start gap-3 rounded-none px-4 py-3 text-left hover:bg-surface-tint active:bg-surface-tint"
        >
          <IconMail size={16} aria-hidden className="mt-0.5 shrink-0 text-text-tertiary" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold text-text-primary">{mail.subject || '(no subject)'}</span>
            <span className="block truncate text-xs font-normal text-text-secondary">{mail.from} · {ago(mail.receivedAt)}</span>
          </span>
          {mail.kind === 'school' && <StatusPill tone="accent" size="sm" dot={false}>School</StatusPill>}
          <IconChevronDown size={16} aria-hidden className={cn('mt-0.5 shrink-0 text-text-tertiary transition-transform', open && 'rotate-180')} />
        </Button>
        {open && (
          <div className="space-y-4 border-t border-border-subtle px-4 py-4">
            <p className="max-h-72 max-w-prose overflow-y-auto whitespace-pre-wrap wrap-anywhere text-sm text-text-primary">
              {mail.body || 'This message has no text.'}
            </p>
            <div className="space-y-2">
              <label htmlFor={`link-${mail.id}`} className="block text-sm font-medium text-text-secondary">File under a coach</label>
              <Input
                id={`link-${mail.id}`}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search by name, school or email"
                className="max-w-md"
              />
              {choices.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {choices.map((c) => (
                    <Button key={c.id} variant="ghost" disabled={busy} onClick={() => onLink(c)} className={CRM_SECONDARY_ACTION_CLASS}>
                      {c.name} · {c.school}
                    </Button>
                  ))}
                </div>
              ) : (
                q && <p className="text-sm text-text-tertiary">No coach matches.</p>
              )}
            </div>
            <Button variant="ghost" disabled={busy} onClick={onReview} className={CRM_TERTIARY_ACTION_CLASS}>
              <IconCheck size={16} aria-hidden /> Clear without filing
            </Button>
          </div>
        )}
      </Surface>
    </li>
  );
}
