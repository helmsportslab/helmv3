'use client';

import { Search } from 'lucide-react';
import { useContext, useSyncExternalStore } from 'react';
import { QcCtx } from '../quick-chat/qc-context';
import { useChPhoneHint } from '../../lib/use-phone';
import { Icon } from '../../ui/Icon';
import { Keys } from './Keys';
import { openCommandPalette, useCommandDesktop } from './palette-open';
import { isApple, modKey } from './shortcuts';

const neverChanges = () => () => {};

/**
 * The top bar's search (B11): a key drawn as a search field, with the palette's chord beside it, that opens the one command
 * palette (CommandLayer) the way Cmd or Ctrl K does. Desktop only, where the command layer runs. The server draws the field too,
 * so the top bar arrives whole (HOME-C23); the chord is the platform's own (the Command key on a Mac), so the browser adds it, in
 * room the field already has. A wide screen without a pointer that hovers never sees it: shell.css hides it there.
 */
export function SearchPill({ wide = false }: { wide?: boolean }) {
  const desktop = useCommandDesktop(!useChPhoneHint());
  /** Null until the browser says whose keyboard it is. */
  const apple = useSyncExternalStore(neverChanges, () => isApple(navigator), () => null);
  // It offers CoachHelm only where the palette's Ask row can (quick chat on: a coach with CoachHelm).
  const asks = !!useContext(QcCtx)?.on;
  if (!desktop) return null;
  return (
    <button data-ctl="CTL-P001-042"
      type="button"
      className={'ch-topbar__search' + (wide ? ' ch-topbar__search--wide' : '')}
      aria-haspopup="dialog"
      aria-keyshortcuts={apple === null ? undefined : apple ? 'Meta+K' : 'Control+K'}
      onClick={(e) => {
        // Safari doesn't focus a button it clicks, so the palette's dialog would hand focus back to the page on Esc.
        e.currentTarget.focus({ preventScroll: true });
        openCommandPalette();
      }}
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
      {apple !== null && <Keys keys={[modKey(apple), 'K']} />}
    </button>
  );
}
