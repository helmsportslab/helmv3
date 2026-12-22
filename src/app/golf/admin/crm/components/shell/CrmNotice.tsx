import type { ReactNode } from 'react';

/** Something you should know, in the place it's about: what failed, what is late, or what to do next. */
export function CrmNotice({ tone = 'info', title, action, children }: {
  tone?: 'info' | 'warning' | 'danger';
  title: ReactNode;
  action?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div role={tone === 'info' ? undefined : 'alert'} className="crm-notice" data-tone={tone}>
      <div className="min-w-0 flex-1 basis-56">
        <p className="crm-notice__title">{title}</p>
        {children && <div className="crm-notice__text">{children}</div>}
      </div>
      {action}
    </div>
  );
}
