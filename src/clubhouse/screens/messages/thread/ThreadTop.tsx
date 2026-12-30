'use client';

import { Component, type RefObject } from 'react';
import type { ChMessagesApi } from '../api/types';
import { InlineNotice } from '../../../ui/Notices';
import { Spinner } from '../../../ui/Spinner';

/** Above the oldest message: older ones on their way, the page that failed, or that this is where the conversation starts. */
export function ThreadTop({ older }: { older: NonNullable<ChMessagesApi['older']> }) {
  if (older.failed) {
    return <InlineNotice code="CH-7220" title="Older messages didn’t load" body="Everything below is still here." onRetry={() => void older.loadOlder()} retrying={older.loading} />;
  }
  if (!older.hasOlder && !older.atStart) return null;
  // One height for both, so the line never moves the messages under it.
  return (
    <div className="ch-ms-top" data-ch="thread-top">
      {older.hasOlder ? (
        older.loading && (
          <span role="status">
            <Spinner size="sm" />
            <span className="ch-sr-only">Loading older messages</span>
          </span>
        )
      ) : (
        <span>Start of the conversation</span>
      )}
    </div>
  );
}

interface KeepPlaceProps {
  scroller: RefObject<HTMLElement | null>;
  /** The oldest message shown. */
  first: string | null;
  /** Whatever else changes the height above it. */
  top: string;
}

/**
 * Holds the reader's place when older messages, or the line above them, go in over what they are reading: the message
 * that was oldest is measured just before the change and just after, and the scroll takes up the difference. A class,
 * because only a class can measure the page in the moment before it changes. The browser's own scroll anchoring is off for
 * that moment, so the two never both move it.
 */
export class KeepPlace extends Component<KeepPlaceProps> {
  private row(id: string | null): HTMLElement | null {
    return id ? (this.props.scroller.current?.querySelector<HTMLElement>(`[id="ch-ms-message-${id}"]`) ?? null) : null;
  }

  override getSnapshotBeforeUpdate(prev: KeepPlaceProps): number | null {
    if (prev.first === this.props.first && prev.top === this.props.top) return null;
    return this.row(prev.first)?.getBoundingClientRect().top ?? null;
  }

  override componentDidUpdate(prev: KeepPlaceProps, _state: unknown, was: number | null) {
    if (was === null) return;
    const s = this.props.scroller.current;
    const now = this.row(prev.first)?.getBoundingClientRect().top;
    if (!s || now === undefined || Math.abs(now - was) < 1) return;
    s.style.setProperty('overflow-anchor', 'none');
    s.scrollTop += now - was;
    requestAnimationFrame(() => s.style.removeProperty('overflow-anchor'));
  }

  override render() {
    return null;
  }
}
