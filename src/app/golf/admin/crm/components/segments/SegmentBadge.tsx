'use client';

import { cn } from '@/lib/utils';
import { IconBookmark } from '@/components/icons';
import type { CrmSegment } from '@/app/golf/admin/crm/types/foundations';
import { Button } from '@/components/ui/button';

interface SegmentBadgeProps {
  segment: CrmSegment;
  /** Optional: pre-computed count of coaches matching this segment. */
  count?: number;
  /** Render variant — "pill" for the rail, "chip" for table cells. */
  variant?: 'pill' | 'chip';
  isActive?: boolean;
  onClick?: () => void;
  onContextMenu?: (e: React.MouseEvent) => void;
  className?: string;
}

export function SegmentBadge({
  segment,
  count,
  variant = 'pill',
  isActive = false,
  onClick,
  onContextMenu,
  className,
}: SegmentBadgeProps) {
  if (variant === 'chip') {
    return (
      <Button variant="primary"
        type="button"
        onClick={onClick}
        title={segment.description ?? segment.name}
        className={cn(
          'inline-flex items-center gap-1 px-1.5 py-0.5 rounded-fw-sm text-caption font-medium',
          'bg-accent-50 text-accent-700 border border-accent-200/60',
          'hover:bg-accent-100 transition-colors',
          'max-w-[120px] truncate',
          className,
        )}
      >
        <IconBookmark size={9} />
        <span className="truncate">{segment.name}</span>
      </Button>
    );
  }

  return (
    <Button variant="ghost"
      type="button"
      onClick={onClick}
      onContextMenu={onContextMenu}
      title={segment.description ?? segment.name}
      aria-pressed={isActive}
      className={cn('crm-nav', isActive && 'bg-nav-surface', className)}
    >
      <span className="flex min-w-0 flex-1 items-center gap-[11px]">
        <IconBookmark size={16} className="shrink-0" aria-hidden />
        <span className="truncate text-left leading-5">{segment.name}</span>
      </span>
      {typeof count === 'number' && (
        <span className="crm-nav__n">{count}</span>
      )}
    </Button>
  );
}
