import type { ReactNode } from 'react';
import { Tile } from '../../ui/Tile';

/**
 * A card of the course page and of a round's notes (design A, 31 Dec 2026): the shared `Tile` with a line under its title.
 * The head's control stands beside the title and that line together, and at a large text size they fold under each other.
 * `foot` is the card's last row, drawn to its sides over a hairline.
 */
export function PieceCard({ title, sub, action, foot, flush = false, busy = false, id, code, className, children }: {
  title: ReactNode;
  sub?: ReactNode;
  action?: ReactNode;
  foot?: ReactNode;
  /** Rows that draw to the card's sides. */
  flush?: boolean;
  busy?: boolean;
  /** An id on the card's content, for a control that points at it. */
  id?: string;
  code?: string;
  className?: string;
  children?: ReactNode;
}) {
  const has = sub != null && sub !== '';
  return (
    <Tile title={title} action={action} flush={flush} busy={busy} code={code} className={`ch-ch-card${has ? ' has-sub' : ''}${foot != null ? ' has-foot' : ''}${className ? ` ${className}` : ''}`}>
      {has && <div className="ch-ch-card__sub">{sub}</div>}
      {children != null && (
        <div className="ch-ch-card__in" id={id}>
          {children}
        </div>
      )}
      {foot != null && <div className="ch-ch-card__foot">{foot}</div>}
    </Tile>
  );
}
