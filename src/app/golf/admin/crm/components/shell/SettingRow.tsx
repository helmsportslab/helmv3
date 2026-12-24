import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** How to put it right, for whoever looks after the site. */
export const Steps = ({ children }: { children: ReactNode }) => (
  <details className="crm-fold"><summary>How to fix it</summary><div className="pb-1">{children}</div></details>
);

/** One thing the CRM depends on: its name, how it is doing, and what that means. */
export function SettingRow({ name, state, late, detail, action }: {
  name: string;
  /** One or two words: "Working", "Missing". */
  state: string;
  /** Needs you. */
  late?: boolean;
  detail: ReactNode;
  action?: ReactNode;
}) {
  return (
    <li className="crm-setting">
      <div className="min-w-0 flex-1 basis-60">
        <p className="flex items-baseline gap-2">
          <span className="crm-row-name">{name}</span>
          <span className={cn('crm-row-when', late && 'crm-late')}>{state}</span>
        </p>
        <div className="crm-sub">{detail}</div>
      </div>
      {action}
    </li>
  );
}
