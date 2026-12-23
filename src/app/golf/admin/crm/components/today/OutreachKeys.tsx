import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { CRM_SECONDARY_ACTION_CLASS, CRM_TERTIARY_ACTION_CLASS } from '../../page-contracts';

/** The two ways to write to a list, the same on every card of Today: ten at once from Gmail, or each in turn. */
export function OutreachKeys({ tens, each, note }: {
  tens?: { count: number; who: string; onSend: () => void };
  each?: { count: number; onWrite: () => void };
  note?: string;
}) {
  if (!tens && !each) return null;
  return (
    <div className="px-4 pb-3">
      <div className="flex gap-2">
        {tens && <Button variant="ghost" onClick={tens.onSend} aria-label={`Send to ${tens.count} ${tens.who}`} className={cn(CRM_SECONDARY_ACTION_CLASS, 'max-md:flex-1 max-[22.4rem]:flex-auto')}>Send to {tens.count}</Button>}
        {each && <Button variant="ghost" onClick={each.onWrite} aria-label={`Write one by one to ${each.count}`} className={cn(tens ? CRM_TERTIARY_ACTION_CLASS : CRM_SECONDARY_ACTION_CLASS, 'max-md:flex-1 max-[22.4rem]:flex-auto')}>Write one by one</Button>}
      </div>
      {note && <p className="mt-1.5 crm-card__note">{note}</p>}
    </div>
  );
}
