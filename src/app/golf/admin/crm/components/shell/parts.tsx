import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** Two letters for a person, one for a single name. */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter((w) => /[a-z]/i.test(w));
  const first = words[0]?.[0] ?? '?';
  const last = words.length > 1 ? words[words.length - 1]![0] : '';
  return (first + last).toUpperCase();
}

/** Clubhouse's four quiet avatar grounds. The same person always gets the same one. */
const TINTS = ['#e4e1d8', '#dbe7dc', '#dce4e9', '#efe0d9'];
const tintOf = (name: string) => TINTS[[...name].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % TINTS.length];

export function CrmAvatar({ name, size = 40, className }: { name: string; size?: 32 | 40 | 56; className?: string }) {
  return (
    <span aria-hidden className={cn('crm-avatar', className)} style={{ background: tintOf(name), width: size, height: size, fontSize: size === 56 ? 20 : size === 40 ? 14 : 12 }}>
      {initials(name)}
    </span>
  );
}

/** One card: a title, an optional line and control beside it, and rows split by inset hairlines. */
export function CrmCard({
  title,
  note,
  action,
  children,
  className,
}: {
  title: string;
  note?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section aria-label={title} className={cn('crm-card', className)}>
      <div className="crm-card__head">
        <div className="min-w-0">
          <h2 className="crm-card__title">{title}</h2>
          {note && <p className="crm-card__note">{note}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

/** A tick with its words, all of it the target. */
export function CrmCheck({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 text-[15px] leading-5 text-text-primary">
      <input type="checkbox" className="crm-check" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}
