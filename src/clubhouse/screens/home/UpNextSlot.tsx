'use client';

import { useRef, type ReactNode } from 'react';
import type { ChHomeEvent } from '../../data/home';
import { Swap } from '../../ui/Swap';
import { Countdown } from './Countdown';
import { HomeTile } from './HomeTile';
import { UpNext } from './UpNext';
import type { Fail } from './board-fail';
import { TILE_FAILED } from './board-model';
import { useArrive } from './use-arrive';
import { countdownTo } from './event-links';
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
}) {
  const slot = useRef<HTMLDivElement | null>(null);
  const mode = fail ? 'failed' : e ? 'ready' : 'empty';
  // To or from the green card the whole card is new, so the whole card fades in; between the other two HomeTile fades its body.
  useArrive(slot, mode, (el) => el.firstElementChild, (was, is) => was === 'ready' || is === 'ready');
  let body: ReactNode;
  if (fail) body = <HomeTile tile="upnext" title="Up next" mode="failed" what={TILE_FAILED.upnext.what} reassure={TILE_FAILED.upnext.reassure} quiet={fail === 'quiet'} />;
  else if (!e)
    body = (
      <HomeTile
        tile="upnext"
        title="Up next"
        mode="empty"
        visual={<OutlineFlaps />}
        line="No events coming up"
        sentence={who === 'coach' ? 'Practices, qualifiers and travel show up here with a countdown.' : 'Your coach’s practices and events will show here with a countdown.'}
        action={action}
      />
    );
  else {
    const until = countdownTo(e);
    body = (
      <Swap swapKey={e.id}>
        <UpNext key={e.id} e={e} now={now} unaccepted={unaccepted}>
          {until && <Countdown to={until} frozen={frozen} serverNow={serverNow} lead={e.trip ? 'Leaves in' : undefined} />}
        </UpNext>
      </Swap>
    );
  }
  return (
    <div ref={slot} className="ch-h-slot" data-slot="upnext" data-ch-mode={mode}>
      {body}
    </div>
  );
}
