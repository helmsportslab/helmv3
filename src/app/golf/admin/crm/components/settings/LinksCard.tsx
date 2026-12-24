'use client';

/** The two addresses every email leads to, to look at and to copy. */
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/sonner';
import { BOOK_IN_EMAIL } from '@/lib/crm/booking-link';
import { DEMO_LINK } from '@/lib/crm/demo-link';
import { CRM_SECONDARY_ACTION_CLASS } from '../../page-contracts';
import { CrmCard } from '../shell/parts';

const LINKS = [
  { name: 'Live demo', url: DEMO_LINK, detail: 'In an email each coach gets their own link: it welcomes them by name, and you see who opened it. Anyone else is asked for a name, an email and a school.' },
  { name: 'Booking page', url: BOOK_IN_EMAIL, detail: 'Opens the page where a coach picks a time with you.' },
];
const plain = (url: string) => url.replace('https://', '');

export function LinksCard() {
  const copy = (url: string) => navigator.clipboard.writeText(url).then(() => toast.success('Copied'), () => toast.error('Your browser wouldn’t copy it'));
  return (
    <CrmCard title="Your links" note="The ready-written emails carry both.">
      <ul className="crm-rows crm-rows--under">
        {LINKS.map(({ name, url, detail }) => (
          <li key={name} className="crm-setting">
            <div className="min-w-0 flex-1 basis-60">
              <p className="crm-row-name">{name}</p>
              <p className="crm-text wrap-anywhere">{plain(url)}</p>
              <p className="crm-sub">{detail}</p>
            </div>
            <div className="flex gap-2">
              <Button variant="ghost" onClick={() => void copy(url)} aria-label={`Copy the ${name.toLowerCase()} link`} className={CRM_SECONDARY_ACTION_CLASS}>Copy</Button>
              <Button asChild variant="ghost" className={CRM_SECONDARY_ACTION_CLASS}>
                <a href={url} target="_blank" rel="noopener noreferrer" aria-label={`Open the ${name.toLowerCase()}`}>Open</a>
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </CrmCard>
  );
}
