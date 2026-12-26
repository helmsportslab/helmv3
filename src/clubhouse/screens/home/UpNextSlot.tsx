'use client';

import type { ReactNode } from 'react';
import type { ChHomeEvent } from '../../data/home';
import { Swap } from '../../ui/Swap';
import { Countdown } from './Countdown';
import { Dial } from './Dial';
import { HomeTile } from './HomeTile';
import { UpNext } from './UpNext';
import type { Fail } from './board-fail';
import { TILE_FAILED } from './board-model';
import { countdownTo, eventEnd } from './event-links';
import type { ChUpNextUnaccepted } from './UpNextUnaccepted';

/** The empty card's outline: four blank countdown flaps in two pairs with a dim colon between them, the loaded flaps' size. */
function OutlineFlaps() {
  return (
    <span className="ch-h-flaps" aria-hidden="true">
      <i />
      <i />
      <b>:</b>
      <i />
      <i />
    </span>
  );
}

/**
 * Up next's slot on the board: the green card when there is an event, its ivory empty card when there is none (green means
 * something is coming), or the failed card. The event swaps with a crossfade when the page moves on (HOME-3). A trip counts
 * down to when it leaves; an all-day event has no time to count to.
 */
export function UpNextSlot({
  who,
  e,
  now,
  serverNow,
  frozen,
  unaccepted,
  fail,
  action,
  hero = false,
}: {
  who: 'coach' | 'player';
  e: ChHomeEvent | null;
  now: Date | null;
  /** When the server built the page (ms): the countdown's first figure. */
  serverNow?: number;
  frozen?: string;
  unaccepted?: ChUpNextUnaccepted | null;
  fail: Fail;
  /** A coach's New event on the empty card, phone only (the desk's header has it). */
  action?: ReactNode;
  /** It sits in the green hero: the countdown is drawn inside its dial. */
  hero?: boolean;
}) {
  let body: ReactNode;
  if (fail) body = <HomeTile tile="upnext" title="Up next" mode="failed" what={TILE_FAILED.upnext.what} reassure={TILE_FAILED.upnext.reassure} quiet={fail === 'quiet'} />;
  else if (!e)
    body = (
      <HomeTile
        tile="upnext"
        title="Up next"
        mode="empty"
        visual={hero ? <Dial lit={0} /> : <OutlineFlaps />}
        line="No events coming up"
        sentence={who === 'coach' ? 'Practices, qualifiers and travel show up here with a countdown.' : 'Your coach’s practices and events will show here with a countdown.'}
        action={action}
      />
    );
  else {
    const until = countdownTo(e);
    body = (
      <Swap swapKey={e.id}>
        <UpNext key={e.id} e={e} now={now} unaccepted={unaccepted} dial={hero}>
          {until && <Countdown to={until} frozen={frozen} serverNow={serverNow} lead={e.trip ? 'Leaves in' : undefined} dial={hero} ends={e.trip ? undefined : { at: eventEnd(e), saved: !!e.endIso }} />}
        </UpNext>
      </Swap>
    );
  }
  return (
    <div className="ch-h-slot" data-slot="upnext" data-hero={hero ? '' : undefined} data-ch-mode={fail ? 'failed' : e ? 'ready' : 'empty'}>
      {body}
    </div>
  );
}
