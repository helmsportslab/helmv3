'use client';

/**
 * InboxView: the one place for what came in and what went out.
 *  · Waiting: people with no personal answer yet
 *  · All: every email, call, reply, demo request and demo visit
 *  · Other: messages from addresses that match no coach
 */
import { useEffect, useState } from 'react';
import { formatDistanceToNow } from 'date-fns';
import { Button } from '@/components/ui/button';
import { getGmailHealth, type JobHealth } from '@/app/golf/actions/crm-sync-health';
import type { InboxCounts } from '@/app/golf/actions/crm-unmatched';
import { CRM_SECONDARY_ACTION_CLASS, INBOX_SECTIONS, type InboxSectionId } from '../../page-contracts';
import { OtherMailView } from '../replies/OtherMailView';
import { CrmSegmented } from '../shell/CrmSegmented';
import { gmailStopped } from '../sync/gmail-stopped';
import { ActivityView } from './ActivityView';
import type { InboxCoach } from './use-waiting';
import { WaitingView } from './WaitingView';
import { CrmNotice } from '../shell/CrmNotice';

interface InboxViewProps {
  section: InboxSectionId;
  onSectionChange: (section: InboxSectionId) => void;
  coaches: InboxCoach[];
  counts: InboxCounts | null;
  /** Who Waiting opens on (see WaitingView). */
  person?: string | null;
  onCoachClick: (coachId: string) => void;
  onLogContact?: (coachId: string) => void;
  onOpenSettings: () => void;
  /** Something was answered, filed or cleared, so `counts` is stale. */
  onChanged?: () => void;
  onCoachAdded?: () => void;
  /** Bump to reload the lists, for example after a call was logged in the coach panel. */
  refreshKey?: number;
}

export function InboxView(props: InboxViewProps) {
  const { section, onSectionChange, coaches, counts, onCoachClick, onLogContact, onChanged, onCoachAdded, refreshKey } = props;
  const [gmail, setGmail] = useState<JobHealth | null>(null);
  // Logged by the action. A warning nobody can trust is worse than none, so a failed check shows nothing.
  useEffect(() => { getGmailHealth().then(setGmail, () => setGmail(null)); }, []);
  const badge: Record<InboxSectionId, number> = { needs: counts?.waiting ?? 0, activity: 0, other: counts?.other ?? 0 };

  return (
    <div className="space-y-4">
      {gmail && gmailStopped(gmail) && (
        <div className="crm-inbox-tools">
          <CrmNotice
            tone="warning"
            title="New replies are not arriving"
            action={<Button variant="ghost" onClick={props.onOpenSettings} className={CRM_SECONDARY_ACTION_CLASS}>Open Settings</Button>}
          >
            {gmail.lastOkAt ? `Gmail was last read ${formatDistanceToNow(new Date(gmail.lastOkAt), { addSuffix: true })}.` : 'Gmail has not been read yet.'}
          </CrmNotice>
        </div>
      )}
      <div className="crm-inbox-tools">
        <CrmSegmented
          label="Inbox sections"
          value={section}
          options={INBOX_SECTIONS.map((s) => ({ ...s, count: badge[s.id], countLabel: 'waiting' }))}
          onChange={onSectionChange}
        />
      </div>
      {section === 'needs' && (
        <WaitingView
          coaches={coaches}
          person={props.person}
          onOpenCoach={onCoachClick}
          onLogContact={onLogContact}
          onChanged={onChanged}
          onCoachAdded={onCoachAdded}
          refreshKey={refreshKey}
        />
      )}
      {section === 'activity' && <ActivityView coaches={coaches} onOpenCoach={onCoachClick} onLogContact={onLogContact} refreshKey={refreshKey} />}
      {section === 'other' && <OtherMailView coaches={coaches} onChanged={onChanged} />}
    </div>
  );
}
