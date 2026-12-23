'use client';

import { Search } from 'lucide-react';
import { useContext, type MouseEvent } from 'react';
import { QcCtx } from '../quick-chat/qc-context';
import { useChPhone } from '../../lib/use-phone';
import { Icon } from '../../ui/Icon';
import { useClubhouseRole } from '../context';
import { Keys } from './Keys';
import { openCommandPalette, useSearchPlace } from './palette-open';
import { isApple, modKey } from './shortcuts';

const press = (e: MouseEvent<HTMLButtonElement>) => {
  // Safari doesn't focus a button it clicks, so the palette's dialog would hand focus back to the page as it closes.
  e.currentTarget.focus({ preventScroll: true });
  openCommandPalette();
};

/**
 * The top bar's search (B11): a key drawn as a search field, with the palette's chord beside it, that opens the one command
 * palette (CommandLayer) the way Cmd or Ctrl K does. Drawn once on the client, so the chord is the platform's own
 * (the Command key on a Mac), and only where a keyboard is likely: a tablet gets the same field with no chord (SET-C32).
 * The phone has a key of its own (`SearchKey`).
 */
export function SearchPill({ wide = false }: { wide?: boolean }) {
  const place = useSearchPlace();
  // It offers CoachHelm only where the palette's Ask row can (quick chat on: a coach with CoachHelm).
  const asks = !!useContext(QcCtx)?.on;
  if (place === null || place === 'sheet') return null;
  const desk = place === 'desk';
  const apple = isApple(navigator);
  return (
    <button data-ctl="CTL-P001-042"
      type="button"
      className={'ch-topbar__search' + (wide ? ' ch-topbar__search--wide' : '')}
      aria-haspopup="dialog"
      aria-keyshortcuts={desk ? (apple ? 'Meta+K' : 'Control+K') : undefined}
      onClick={press}
    >
      <Icon icon={Search} size={15} />
      {/* F-0011 (WCAG 2.5.3): named by the word it shows, Search, then what it searches; an aria-label left out the key caps beside it. */}
      {wide ? (
        // The top bar package's field (docs/clubhouse/top-bar SPEC 1): it searches, and its palette asks CoachHelm too.
        <span className="ch-topbar__search-t">{asks ? 'Search or ask CoachHelm' : 'Search'}</span>
      ) : (
        <>
          <span className="ch-topbar__search-t">Search</span>{' '}
          <span className="ch-sr-only">Clubhouse</span>
        </>
      )}
      {desk && <Keys keys={[modKey(apple), 'K']} />}
    </button>
  );
}

/**
 * The phone's search: a key in the bar's trail group that opens the same search as a full sheet (SET-C32: a phone had no
 * search at all). A coach's alone, since the players it finds are; a player has the section menu. Where a page's own
 * action needs the room, or the phone is narrow, the bar leaves it out (top-bar.css) and the section menu's row has it.
 */
export function SearchKey() {
  const phone = useChPhone();
  if (useClubhouseRole() !== 'coach' || !phone) return null;
  return (
    <button data-ctl="CTL-P001-099" type="button" className="ch-topbar__searchkey" aria-label="Search Clubhouse" aria-haspopup="dialog" data-ch-press="" onClick={press}>
      <Icon icon={Search} size={16} />
    </button>
  );
}
