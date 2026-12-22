'use client';

/** What the CRM needs before an email can go out, and how to put right whatever is missing. */
import type { ReactNode } from 'react';
import { getSendingHealth } from '@/app/golf/actions/crm-sync-health';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/sonner';
import { CRM_SECONDARY_ACTION_CLASS } from '../../page-contracts';
import { useEmailKit } from '../email/email-kit';
import { LoadCard } from '../results/parts';
import { useLoad } from '../results/use-load';
import { SettingRow, Steps } from '../shell/SettingRow';

/** Makes the key and saves it in one step, so nobody ever sees it. */
const MAKE_KEY = 'openssl rand -hex 32 | npx vercel env add CRM_UNSUB_SECRET production';

export function SendingCard() {
  const { details, settings, gmail } = useEmailKit();
  const health = useLoad(getSendingHealth);
  const copy = () => navigator.clipboard.writeText(MAKE_KEY).then(() => toast.success('Copied'), () => toast.error('Your browser wouldn’t copy it'));
  return (
    <LoadCard title="Sending" note="What an email needs before the CRM can send it." from={health} isEmpty={() => false} empty="">
      {({ unsubKey, resend, gmail: account }) => {
        const waits = 'Waits for the unsubscribe key.';
        const rows: Array<{ name: string; ready: boolean; state?: string; detail: ReactNode; action?: ReactNode }> = [
          {
            name: 'Unsubscribe links',
            ready: unsubKey,
            state: 'Missing',
            detail: unsubKey ? 'Every email carries one, and the CRM stops writing to anyone who uses it.' : (
              <>
                The CRM sends nothing without them, and they need a key.
                <Steps>Run this in the project’s folder, then deploy:<code className="mt-2 block crm-letter crm-card__note wrap-anywhere">{MAKE_KEY}</code></Steps>
              </>
            ),
            action: !unsubKey && <Button variant="ghost" onClick={() => void copy()} className={CRM_SECONDARY_ACTION_CLASS}>Copy it</Button>,
          },
          {
            name: 'Postal address',
            ready: settings.postalAddress !== '',
            state: details.data ? 'Missing' : 'Unknown',
            detail: settings.postalAddress || 'The law asks for one in every sales email. Add it under Your details.',
          },
          {
            name: 'From your Gmail',
            ready: account && unsubKey,
            state: account ? 'Waiting' : 'Off',
            detail: !account ? 'The CRM opens Gmail with the email written, and you press send.'
              : !unsubKey ? `${waits} Until then the CRM opens Gmail with the email written, and you press send.`
              : gmail.data?.configured ? `First emails, answers and sequences, each as its own email from you. ${gmail.data.sentToday} of ${gmail.data.dailyCap} sent today.` : 'First emails, answers and sequences, each as its own email from you.',
          },
          {
            name: 'From Helm',
            ready: resend && unsubKey,
            state: resend ? 'Waiting' : 'Off',
            detail: !resend ? <>The CRM isn’t connected to Resend.<Steps>Add RESEND_API_KEY in Vercel, then deploy.</Steps></> : unsubKey ? 'Through Resend, for many coaches at once. It reports who opens and clicks.' : `${waits} This is how one email goes to many coaches.`,
          },
        ];
        return (
          <ul className="crm-rows crm-rows--under">
            {rows.map(({ name, ready, state, detail, action }) => <SettingRow key={name} name={name} state={ready ? 'Ready' : state!} late={!ready && state !== 'Off'} detail={detail} action={action} />)}
          </ul>
        );
      }}
    </LoadCard>
  );
}
