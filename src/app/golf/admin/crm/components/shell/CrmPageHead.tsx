import type { ReactNode } from 'react';

/** The page's large title, one line that says something true about it now, and its actions. On a phone the bar has the title and the actions. */
export function CrmPageHead({ title, line, actions }: { title: string; line?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="crm-head mb-2.5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3 lg:mb-5">
      <div className="min-w-0">
        <h1 className="crm-title max-lg:sr-only">{title}</h1>
        {line && <p className="crm-sub mt-1 max-w-[68ch]">{line}</p>}
      </div>
      {actions && <div className="flex items-center gap-2 max-lg:hidden">{actions}</div>}
    </div>
  );
}
