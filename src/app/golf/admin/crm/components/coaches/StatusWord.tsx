import { cn } from '@/lib/utils';

/** A state as a dot and a word. Clubhouse keeps filled pills out of rows, where forty of them say nothing. */
export function StatusWord({ dot, children, title, strong, className }: {
  /** Tailwind background for the dot. */
  dot: string;
  children: string;
  title?: string;
  strong?: boolean;
  className?: string;
}) {
  return (
    <span title={title} className={cn('inline-flex min-w-0 items-center gap-2 text-sm leading-5', strong ? 'font-semibold text-text-primary' : 'text-text-secondary', className)}>
      <span aria-hidden className={cn('size-2 shrink-0 rounded-full', dot)} />
      <span className="truncate">{children}</span>
    </span>
  );
}
