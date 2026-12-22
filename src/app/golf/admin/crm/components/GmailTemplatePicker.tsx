'use client';

import { IconSend } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/native-select';
import type { DomainAuthResult } from '@/lib/crm/domain-auth-check';
import { scoreColdEmail } from '@/lib/crm/spam-score';
import { cn } from '@/lib/utils';
import { CRM_SECONDARY_ACTION_CLASS } from '../page-contracts';

/** The part of a crm_email_templates row the Gmail buttons need to merge and compose. */
export type ManualGmailTemplate = {
  id: string;
  name: string;
  subject: string;
  body: string;
  /** 'html' bodies go out multipart through the direct Gmail path, not as markup in plain text. */
  format: string | null;
};

interface GmailTemplatePickerProps {
  templates: ManualGmailTemplate[];
  active: ManualGmailTemplate | null;
  onChange: (template: ManualGmailTemplate | null) => void;
  /** The Gmail buttons SEND through the Gmail API instead of opening a compose tab. */
  directEnabled?: boolean;
  onSendBatch?: () => void;
  batchSending?: boolean;
  /** SPF, DKIM and DMARC of the sending domain (direct send only). */
  domainAuth?: DomainAuthResult | null;
  /** Today's direct sends against the daily cap (direct send only). */
  sendStatus?: { sentToday: number; dailyCap: number } | null;
}

/** Which template the Gmail buttons write with, and in one line, anything worth knowing before sending it. */
export function GmailTemplatePicker({
  templates,
  active,
  onChange,
  directEnabled = false,
  onSendBatch,
  batchSending = false,
  domainAuth = null,
  sendStatus = null,
}: GmailTemplatePickerProps) {
  // Authoring advice; it never blocks a send.
  const spam = active ? scoreColdEmail({ subject: active.subject, body: active.body }) : null;
  const facts = [
    spam && spam.level !== 'good' && { text: spam.level === 'risk' ? 'Reads like spam' : 'Wording could be tidier', why: spam.issues.join('\n'), warn: true },
    directEnabled && domainAuth && !domainAuth.ok && {
      text: 'Email setup needs a look',
      why: `${domainAuth.domain}\nSPF: ${domainAuth.spf.detail}\nDKIM: ${domainAuth.dkim.detail}\nDMARC: ${domainAuth.dmarc.detail}`,
      warn: true,
    },
    directEnabled && sendStatus && { text: `${sendStatus.sentToday} of ${sendStatus.dailyCap} sent today`, why: 'Sends straight from Gmail, no compose tab', warn: false },
  ].filter((f): f is { text: string; why: string; warn: boolean } => !!f);

  return (
    <div className="flex min-w-0 flex-wrap items-center justify-end gap-x-3 gap-y-1 max-lg:w-full max-lg:justify-start">
      {facts.map((f) => (
        <span key={f.text} title={f.why} className={cn('text-[13px] leading-[18px]', f.warn ? 'text-fw-warning-ink' : 'text-text-tertiary')}>
          {f.text}
        </span>
      ))}
      <NativeSelect
        aria-label="Gmail template"
        value={active?.id ?? ''}
        onChange={(e) => onChange(templates.find((t) => t.id === e.target.value) ?? null)}
        disabled={templates.length === 0}
        className="crm-select max-w-[240px]"
      >
        <option value="">{templates.length === 0 ? 'No templates yet' : 'Pick a Gmail template'}</option>
        {templates.map((t) => (
          <option key={t.id} value={t.id}>{t.name}</option>
        ))}
      </NativeSelect>
      {directEnabled && active && onSendBatch && (
        <Button
          variant="ghost"
          type="button"
          onClick={onSendBatch}
          disabled={batchSending}
          aria-label="Send the next 10 cold emails via Gmail"
          className={cn(CRM_SECONDARY_ACTION_CLASS, 'gap-1.5')}
        >
          <IconSend size={14} aria-hidden /> {batchSending ? 'Sending' : 'Send next 10'}
        </Button>
      )}
    </div>
  );
}
