'use client';

import { useState, type ReactNode } from 'react';
import { format } from 'date-fns';
import { IconX } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { digitsOf } from '@/lib/crm/coach-pages/phone';
import type { Coach } from '../../crm-config';
import { CRM_SECONDARY_ACTION_CLASS, CRM_TERTIARY_ACTION_CLASS } from '../../page-contracts';
import { divisionWords, programWords } from '../coaches/coach-words';
import { EmailStatusBadge } from '../EmailStatusBadge';
import { CrmCard } from '../shell/parts';

/** What is on file, as one grouped list. A row with nothing in it is left out, except email and phone, which offer to add one. An archived coach is read only: leave out the two ways to change them. */
export function DetailsCard({ coach, onEdit, onUpdate }: { coach: Coach; onEdit?: () => void; onUpdate?: (updates: Partial<Coach>) => void }) {
  const [tag, setTag] = useState('');
  const tags = coach.tags ?? [];
  const addTag = () => {
    const next = tag.trim();
    if (next && !tags.includes(next)) onUpdate?.({ tags: [...tags, next] });
    setTag('');
  };
  const add = (what: string) => onEdit && <Button variant="ghost" onClick={onEdit} className="crm-plain">{what}</Button>;

  const page = coach.page_check;
  const day = (iso: string) => format(new Date(iso), 'MMM d, yyyy');
  const rows: Array<[string, ReactNode]> = [
    ['Email', coach.email ? (
      <>
        <a href={`mailto:${coach.email}`} className="crm-plain wrap-anywhere">{coach.email}</a>
        <EmailStatusBadge {...coach} />
      </>
    ) : add('Add an email')],
    // One number can be both, once a likely cell was taken for theirs.
    ['Office phone', coach.phone && digitsOf(coach.phone) === digitsOf(coach.cell_phone) ? null : coach.phone ? <a href={`tel:${coach.phone}`} className="crm-plain">{coach.phone}</a> : add('Add a phone number')],
    ['Cell', coach.cell_phone && <a href={`tel:${coach.cell_phone}`} className="crm-plain">{coach.cell_phone}</a>],
    ['Staff page', page ? (
      <>
        <a href={page.page_url} target="_blank" rel="noopener noreferrer" className="crm-plain">Open the page</a>
        <span className={page.listed ? 'crm-sub' : 'crm-sub crm-late'}>
          {page.listed ? `Listed when checked on ${day(page.checked_at)}` : `Not listed when checked on ${day(page.checked_at)}${page.last_listed_at ? `. Last listed ${day(page.last_listed_at)}` : ''}`}
        </span>
      </>
    ) : coach.athletics_url && <a href={coach.athletics_url} target="_blank" rel="noopener noreferrer" className="crm-plain">Open their golf page</a>],
    ['Program', [divisionWords(coach.division), programWords(coach.program), coach.conference].filter(Boolean).join(', ')],
    ['Players', coach.team_size],
    ['Software', coach.current_software],
    ['Deciding', coach.decision_timeline],
    ['Budget', coach.budget_range],
    ['Reach by', [coach.best_contact_method, coach.best_contact_time].filter(Boolean).join(', ')],
    ['Time zone', coach.timezone],
    ['Problems', coach.pain_points?.join(', ')],
    ['Internal', coach.internal_comments],
    ['Added', [coach.created_at && format(new Date(coach.created_at), 'MMM d, yyyy'), coach.source && `from ${coach.source.replace(/_/g, ' ')}`].filter(Boolean).join(' ')],
  ];

  return (
    <CrmCard title="Details" action={onEdit && <Button variant="ghost" onClick={onEdit} className={`${CRM_TERTIARY_ACTION_CLASS} -my-2 -mr-2`}>Edit</Button>}>
      {coach.notes && <p className="whitespace-pre-wrap px-4 pb-3 crm-text wrap-anywhere">{coach.notes}</p>}
      <dl className="crm-details">
        {rows.filter(([, value]) => value).map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
        {onUpdate ? <div>
          <dt><label htmlFor="coach-tag">Tags</label></dt>
          <dd className="flex-wrap">
            {tags.map((t) => (
              <Button key={t} variant="ghost" onClick={() => onUpdate({ tags: tags.filter((x) => x !== t) })} aria-label={`Remove the tag ${t}`} className="crm-chip gap-1.5">
                {t} <IconX size={12} aria-hidden />
              </Button>
            ))}
            <form className="flex min-w-40 flex-1 gap-2" onSubmit={(e) => { e.preventDefault(); addTag(); }}>
              <Input id="coach-tag" value={tag} onChange={(e) => setTag(e.target.value)} placeholder="Add a tag" className="min-w-0 flex-1" />
              {tag.trim() && <Button variant="ghost" type="submit" className={CRM_SECONDARY_ACTION_CLASS}>Add</Button>}
            </form>
          </dd>
        </div> : tags.length > 0 && <div><dt>Tags</dt><dd>{tags.join(', ')}</dd></div>}
      </dl>
    </CrmCard>
  );
}
