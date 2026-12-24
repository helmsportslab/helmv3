'use client';

/** What a sent email said, read when somebody asks for it: a history can hold hundreds. */
import { useState } from 'react';
import { getSentEmail, type SentEmailText } from '@/app/golf/actions/crm-sent-email';
import { Button } from '@/components/ui/button';
import { CRM_TERTIARY_ACTION_CLASS } from '../../page-contracts';
import { errorText } from '../error-text';
import { MailText } from '../inbox/MailText';

export function SentEmail({ id, title }: { id: string; title: string }) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState<SentEmailText | { error: string } | null>(null);

  const read = () => {
    setEmail(null);
    getSentEmail(id).then(setEmail, (err: unknown) => setEmail({ error: errorText(err) }));
  };
  const toggle = () => {
    if (!open && (!email || 'error' in email)) read();
    setOpen(!open);
  };

  return (
    <>
      <Button variant="ghost" aria-expanded={open} aria-label={open ? `Hide the email, ${title}` : `Read it, ${title}`} onClick={toggle} className={`${CRM_TERTIARY_ACTION_CLASS} -ml-3`}>
        {open ? 'Hide the email' : 'Read it'}
      </Button>
      {open && (
        <div className="crm-event__mail" role="status">
          {!email ? <p className="crm-card__note">Getting the email</p>
            : 'error' in email ? <p className="crm-card__note">{email.error}</p>
            : (
              <>
                {email.from === 'template' && <p className="mb-2 crm-card__note">The email itself is no longer kept. This is its template, as it reads today.</p>}
                <MailText text={email.text} empty="It had no words." />
              </>
            )}
        </div>
      )}
    </>
  );
}
